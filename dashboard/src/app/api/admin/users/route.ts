import { getSession } from "@/lib/auth-session"
import { isSuperAdmin } from "@/lib/admin"
import { extractUserIdentities } from "@/lib/user-lookup"
import { prisma } from "@/lib/db"
import { NextResponse } from "next/server"

// Get all users for admin panel - Superadmin only
export async function GET(req: Request) {
    const session = await getSession()
    if (!session || !isSuperAdmin(session.user)) return new NextResponse("Unauthorized", { status: 401 })

    try {
        const { searchParams } = new URL(req.url)
        const search = (searchParams.get("search") || "").trim()
        const limit = parseInt(searchParams.get("limit") || "50")
        const offset = parseInt(searchParams.get("offset") || "0")

        const where = search
            ? {
                  OR: [
                      { username: { contains: search, mode: "insensitive" as const } },
                      { globalName: { contains: search, mode: "insensitive" as const } },
                      { robloxUsername: { contains: search, mode: "insensitive" as const } },
                      { discordId: { contains: search } },
                      { id: { contains: search } },
                  ],
              }
            : {}

        const [dbUsers, totalCount] = await Promise.all([
            prisma.user.findMany({
                where,
                take: limit,
                skip: offset,
                orderBy: { createdAt: "desc" },
            }),
            prisma.user.count({ where }),
        ])

        const users = dbUsers.map(extractUserIdentities)

        return NextResponse.json({
            users,
            totalCount,
        })
    } catch (e) {
        console.error("Users fetch error:", e)
        return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 })
    }
}
