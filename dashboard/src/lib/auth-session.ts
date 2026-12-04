import crypto from "crypto"
import { cookies } from "next/headers"
import { SignJWT, jwtVerify } from "jose"
import { prisma } from "./db"

export const SESSION_COOKIE_NAME = "butmod_session"
const SESSION_ISSUER = "butmod-auth"
const SESSION_AUDIENCE = "butmod-dashboard"
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7 // 7 days

const g = globalThis as unknown as { _butmodDevSecret?: string }

export function getAuthSecretString(): string {
    const configured =
        process.env.AUTH_SECRET ||
        process.env.NEXTAUTH_SECRET ||
        process.env.INTERNAL_SYNC_SECRET

    if (configured) return configured

    if (process.env.NODE_ENV === "production") {
        throw new Error("AUTH_SECRET (or NEXTAUTH_SECRET) must be set in production.")
    }

    if (!g._butmodDevSecret) {
        g._butmodDevSecret = crypto.randomBytes(32).toString("hex")
        console.warn("[Auth] AUTH_SECRET is not set — using an ephemeral dev secret.")
    }
    return g._butmodDevSecret
}

export function getAuthSecretBytes(): Uint8Array {
    return crypto.createHash("sha256").update(getAuthSecretString()).digest()
}

function getEncryptionKey(): Buffer {
    return crypto.createHash("sha256").update(`token-enc:${getAuthSecretString()}`).digest()
}

export function encryptToken(plaintext: string): string {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv)
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
    const tag = cipher.getAuthTag()
    return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`
}

export function decryptToken(ciphertext: string): string | null {
    try {
        const parts = ciphertext.split(".")
        if (parts.length !== 3) return null
        const [ivB64, tagB64, dataB64] = parts
        const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            getEncryptionKey(),
            Buffer.from(ivB64, "base64url")
        )
        decipher.setAuthTag(Buffer.from(tagB64, "base64url"))
        const decrypted = Buffer.concat([
            decipher.update(Buffer.from(dataB64, "base64url")),
            decipher.final(),
        ])
        return decrypted.toString("utf8")
    } catch {
        return null
    }
}

export interface SessionJwtPayload {
    userId: string
    discordId: string
}

export async function signSessionToken(payload: SessionJwtPayload): Promise<string> {
    return await new SignJWT({ userId: payload.userId, discordId: payload.discordId })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
        .setIssuer(SESSION_ISSUER)
        .setAudience(SESSION_AUDIENCE)
        .sign(getAuthSecretBytes())
}

export async function verifySessionToken(token: string): Promise<SessionJwtPayload | null> {
    try {
        const { payload } = await jwtVerify(token, getAuthSecretBytes(), {
            issuer: SESSION_ISSUER,
            audience: SESSION_AUDIENCE,
        })
        if (typeof payload.userId !== "string" || typeof payload.discordId !== "string") {
            return null
        }
        return { userId: payload.userId, discordId: payload.discordId }
    } catch {
        return null
    }
}

export function shouldUseSecureCookie(): boolean {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || ""
    if (appUrl) {
        return appUrl.startsWith("https://")
    }
    return process.env.NODE_ENV === "production"
}

export function sessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
    return {
        httpOnly: true,
        sameSite: "lax" as const,
        secure: shouldUseSecureCookie(),
        path: "/",
        maxAge,
    }
}

/**
 * Returns the authenticated session user backed by the local PostgreSQL User table,
 * or null if not logged in.
 */
export async function getSession() {
    try {
        const cookieStore = await cookies()
        const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value
        if (!rawToken) return null

        const payload = await verifySessionToken(rawToken)
        if (!payload) return null

        const dbUser = await prisma.user.findUnique({
            where: { id: payload.userId },
            select: {
                id: true,
                discordId: true,
                username: true,
                globalName: true,
                avatarUrl: true,
                robloxId: true,
                robloxUsername: true,
                subscriptionPlan: true,
                linkedServerId: true,
            },
        })

        if (!dbUser) return null

        return {
            user: {
                id: dbUser.id,
                username: dbUser.username,
                name: dbUser.globalName || dbUser.username,
                image: dbUser.avatarUrl || undefined,
                discordId: dbUser.discordId,
                robloxId: dbUser.robloxId || undefined,
                robloxUsername: dbUser.robloxUsername || undefined,
                robloxAvatar: undefined as string | undefined,
                subscriptionPlan: dbUser.subscriptionPlan || null,
                linkedServerId: dbUser.linkedServerId || undefined,
            },
        }
    } catch {
        return null
    }
}

/**
 * Returns a valid Discord OAuth access token for the user, refreshing it if expired.
 */
export async function getDiscordAccessToken(userId: string): Promise<string | null> {
    const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            discordAccessToken: true,
            discordRefreshToken: true,
            discordTokenExpiresAt: true,
        },
    })

    if (!dbUser?.discordAccessToken) return null

    const accessToken = decryptToken(dbUser.discordAccessToken)
    if (!accessToken) return null

    const isExpiringSoon =
        dbUser.discordTokenExpiresAt &&
        dbUser.discordTokenExpiresAt.getTime() - Date.now() < 60_000

    if (!isExpiringSoon) return accessToken

    if (!dbUser.discordRefreshToken) return accessToken
    const refreshToken = decryptToken(dbUser.discordRefreshToken)
    if (!refreshToken) return accessToken

    const clientId = process.env.CLIENT_ID || process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID
    const clientSecret = process.env.DISCORD_CLIENT_SECRET
    if (!clientId || !clientSecret) return accessToken

    try {
        const res = await fetch("https://discord.com/api/v10/oauth2/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: "refresh_token",
                refresh_token: refreshToken,
            }),
        })

        if (!res.ok) return accessToken
        const tokenData = await res.json()
        if (!tokenData.access_token) return accessToken

        const expiresAt = tokenData.expires_in
            ? new Date(Date.now() + Number(tokenData.expires_in) * 1000)
            : null

        await prisma.user.update({
            where: { id: dbUser.id },
            data: {
                discordAccessToken: encryptToken(tokenData.access_token),
                ...(tokenData.refresh_token
                    ? { discordRefreshToken: encryptToken(tokenData.refresh_token) }
                    : {}),
                ...(expiresAt ? { discordTokenExpiresAt: expiresAt } : {}),
            },
        })

        return tokenData.access_token as string
    } catch {
        return accessToken
    }
}
