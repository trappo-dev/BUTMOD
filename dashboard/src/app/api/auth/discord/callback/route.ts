import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db"
import {
    SESSION_COOKIE_NAME,
    encryptToken,
    sessionCookieOptions,
    signSessionToken,
} from "@/lib/auth-session"

const OAUTH_STATE_COOKIE = "butmod_oauth_state"
const OAUTH_REDIRECT_COOKIE = "butmod_oauth_redirect"

function getAppOrigin(req: NextRequest): string {
    const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "")
    if (configured) return configured
    return req.nextUrl.origin
}

function buildDiscordAvatarUrl(discordUser: { id: string; avatar?: string | null }): string {
    if (discordUser.avatar) {
        const ext = discordUser.avatar.startsWith("a_") ? "gif" : "png"
        return `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.${ext}?size=256`
    }
    try {
        const index = Number((BigInt(discordUser.id) >> BigInt(22)) % BigInt(6))
        return `https://cdn.discordapp.com/embed/avatars/${index}.png`
    } catch {
        return `https://cdn.discordapp.com/embed/avatars/0.png`
    }
}

export async function GET(req: NextRequest) {
    const origin = getAppOrigin(req)
    const errorParam = req.nextUrl.searchParams.get("error")
    if (errorParam) {
        return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorParam)}`)
    }

    const code = req.nextUrl.searchParams.get("code")
    const state = req.nextUrl.searchParams.get("state")
    const expectedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value
    const redirectPath = req.cookies.get(OAUTH_REDIRECT_COOKIE)?.value || "/dashboard"

    if (!code || !state || !expectedState || state !== expectedState) {
        return NextResponse.redirect(`${origin}/login?error=invalid_oauth_state`)
    }

    const clientId = process.env.CLIENT_ID || process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID
    const clientSecret = process.env.DISCORD_CLIENT_SECRET
    if (!clientId || !clientSecret) {
        return NextResponse.redirect(`${origin}/login?error=oauth_not_configured`)
    }

    try {
        const callbackUrl = `${origin}/api/auth/discord/callback`
        const tokenRes = await fetch("https://discord.com/api/v10/oauth2/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: "authorization_code",
                code,
                redirect_uri: callbackUrl,
            }),
        })

        if (!tokenRes.ok) {
            console.error("[Discord OAuth] Token exchange failed:", tokenRes.status)
            return NextResponse.redirect(`${origin}/login?error=token_exchange_failed`)
        }

        const tokenData = await tokenRes.json()
        const accessToken = tokenData.access_token as string | undefined
        if (!accessToken) {
            return NextResponse.redirect(`${origin}/login?error=missing_access_token`)
        }

        const userRes = await fetch("https://discord.com/api/v10/users/@me", {
            headers: { Authorization: `Bearer ${accessToken}` },
        })

        if (!userRes.ok) {
            console.error("[Discord OAuth] Failed to fetch Discord user:", userRes.status)
            return NextResponse.redirect(`${origin}/login?error=discord_profile_failed`)
        }

        const discordUser = await userRes.json()
        const discordId = String(discordUser.id)
        const username = String(discordUser.username || "user")
        const globalName = discordUser.global_name ? String(discordUser.global_name) : null
        const avatarUrl = buildDiscordAvatarUrl({ id: discordId, avatar: discordUser.avatar })
        const expiresAt = tokenData.expires_in
            ? new Date(Date.now() + Number(tokenData.expires_in) * 1000)
            : null

        const user = await prisma.user.upsert({
            where: { discordId },
            update: {
                username,
                globalName,
                avatarUrl,
                discordAccessToken: encryptToken(accessToken),
                ...(tokenData.refresh_token
                    ? { discordRefreshToken: encryptToken(String(tokenData.refresh_token)) }
                    : {}),
                ...(expiresAt ? { discordTokenExpiresAt: expiresAt } : {}),
            },
            create: {
                discordId,
                username,
                globalName,
                avatarUrl,
                discordAccessToken: encryptToken(accessToken),
                discordRefreshToken: tokenData.refresh_token
                    ? encryptToken(String(tokenData.refresh_token))
                    : null,
                discordTokenExpiresAt: expiresAt,
            },
        })

        // Keep existing Member rows linked by discordId in sync with userId
        await prisma.member.updateMany({
            where: { discordId, userId: discordId },
            data: { userId: user.id },
        }).catch(() => {})

        const sessionJwt = await signSessionToken({
            userId: user.id,
            discordId: user.discordId,
        })

        const safeRedirect =
            redirectPath.startsWith("/") && !redirectPath.startsWith("//")
                ? redirectPath
                : "/dashboard"

        const res = NextResponse.redirect(`${origin}${safeRedirect}`)
        res.cookies.set(SESSION_COOKIE_NAME, sessionJwt, sessionCookieOptions())
        res.cookies.delete(OAUTH_STATE_COOKIE)
        res.cookies.delete(OAUTH_REDIRECT_COOKIE)
        return res
    } catch (e) {
        console.error("[Discord OAuth] Callback error:", e)
        return NextResponse.redirect(`${origin}/login?error=oauth_callback_error`)
    }
}
