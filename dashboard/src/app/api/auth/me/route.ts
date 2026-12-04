import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth-session"
import { isSuperAdmin } from "@/lib/admin"

export async function GET() {
    const session = await getSession()
    if (!session) {
        return NextResponse.json({ user: null })
    }

    return NextResponse.json({
        user: {
            ...session.user,
            isSuperAdmin: isSuperAdmin(session.user),
        },
    })
}
