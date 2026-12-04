import crypto from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { shouldUseSecureCookie } from "@/lib/auth-session"

const OAUTH_STATE_COOKIE = "butmod_oauth_state"
const OAUTH_REDIRECT_COOKIE = "butmod_oauth_redirect"

function sanitizeRedirectUrl(raw: string | null): string {
    if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
        return "/dashboard"
    }
    return raw
}

function getAppOrigin(req: NextRequest): string {
    const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "")
    if (configured) return configured
    return req.nextUrl.origin
}

export async function GET(req: NextRequest) {
    const clientId = process.env.CLIENT_ID || process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID
    const clientSecret = process.env.DISCORD_CLIENT_SECRET

    if (!clientId || !clientSecret) {
        return NextResponse.json(
            {
                error: "Discord OAuth2 is not configured. Set CLIENT_ID and DISCORD_CLIENT_SECRET in environment variables.",
            },
            { status: 500 }
        )
    }

    const state = crypto.randomBytes(24).toString("hex")
    const redirectAfterLogin = sanitizeRedirectUrl(req.nextUrl.searchParams.get("redirect_url"))
    const callbackUrl = `${getAppOrigin(req)}/api/auth/discord/callback`

    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: callbackUrl,
        response_type: "code",
        scope: "identify guilds",
        state,
    })

    const res = NextResponse.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`)

    const cookieOpts = {
        httpOnly: true,
        sameSite: "lax" as const,
        secure: shouldUseSecureCookie(),
        path: "/",
        maxAge: 60 * 10,
    }

    res.cookies.set(OAUTH_STATE_COOKIE, state, cookieOpts)
    res.cookies.set(OAUTH_REDIRECT_COOKIE, redirectAfterLogin, cookieOpts)
    return res
}
