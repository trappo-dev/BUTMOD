import { NextRequest, NextResponse } from "next/server"
import { SESSION_COOKIE_NAME, shouldUseSecureCookie } from "@/lib/auth-session"

export async function POST() {
    const res = NextResponse.json({ ok: true })
    res.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: shouldUseSecureCookie(),
        path: "/",
        maxAge: 0,
    })
    return res
}

export async function GET(req: NextRequest) {
    const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || req.nextUrl.origin
    const res = NextResponse.redirect(`${origin}/`)
    res.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: shouldUseSecureCookie(),
        path: "/",
        maxAge: 0,
    })
    return res
}
