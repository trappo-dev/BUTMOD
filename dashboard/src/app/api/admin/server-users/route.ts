import { getSession } from "@/lib/auth-session"
import { isServerAdmin } from "@/lib/admin"
import { extractUserIdentities } from "@/lib/user-lookup"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/db"

// Get local users who are members of this specific server
export async function GET(req: Request) {
    const session = await getSession()
    if (!session) return new NextResponse("Unauthorized", { status: 401 })

    try {
        const { searchParams } = new URL(req.url)
        const serverId = searchParams.get("serverId")
        const search = searchParams.get("search") || ""
        const limit = parseInt(searchParams.get("limit") || "50")
        const offset = parseInt(searchParams.get("offset") || "0")

        if (!serverId) {
            return NextResponse.json({ error: "Missing serverId" }, { status: 400 })
        }

        const hasAccess = await isServerAdmin(session.user, serverId)
        if (!hasAccess) {
            return NextResponse.json({ error: "Access denied" }, { status: 403 })
        }

        const serverMembers = await prisma.member.findMany({
            where: { serverId },
            select: { userId: true, discordId: true }
        })

        const allowedUserIds = Array.from(new Set(serverMembers.map(m => m.userId).filter(Boolean)))
        const allowedDiscordIds = Array.from(new Set(serverMembers.map(m => m.discordId).filter(Boolean) as string[]))

        if (allowedUserIds.length === 0 && allowedDiscordIds.length === 0) {
            return NextResponse.json({ users: [], totalCount: 0 })
        }

        const whereClause: any = {
            OR: [
                ...(allowedUserIds.length > 0 ? [{ id: { in: allowedUserIds } }] : []),
                ...(allowedDiscordIds.length > 0 ? [{ discordId: { in: allowedDiscordIds } }] : []),
            ]
        }

        if (search) {
            whereClause.AND = [{
                OR: [
                    { username: { contains: search, mode: "insensitive" } },
                    { globalName: { contains: search, mode: "insensitive" } },
                    { robloxUsername: { contains: search, mode: "insensitive" } },
                    { discordId: { contains: search } },
                ]
            }]
        }

        const [dbUsers, totalCount] = await Promise.all([
            prisma.user.findMany({
                where: whereClause,
                orderBy: { createdAt: "desc" },
                take: limit,
                skip: offset,
            }),
            prisma.user.count({ where: whereClause })
        ])

        const users = dbUsers.map(extractUserIdentities)

        return NextResponse.json({
            users,
            totalCount
        })
    } catch (e) {
        console.error("Clerk server-users fetch error:", e)
        return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 })
    }
}
