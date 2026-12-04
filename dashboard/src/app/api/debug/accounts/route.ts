import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth-session"
import { isSuperAdmin } from "@/lib/admin"

// Debug endpoint to inspect current session identity
export async function GET() {
    const session = await getSession()
    if (!session) return new NextResponse("Unauthorized", { status: 401 })
    if (!isSuperAdmin(session.user as any)) return new NextResponse("Forbidden", { status: 403 })

    return NextResponse.json({
        userId: session.user.id,
        discordId: session.user.discordId,
        username: session.user.username,
        robloxId: session.user.robloxId || null,
        robloxUsername: session.user.robloxUsername || null,
    }, { status: 200 })
}
