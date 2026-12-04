import { getSession } from "@/lib/auth-session"
import { prisma } from "@/lib/db"
import { NextResponse } from "next/server"
import { checkSecurity } from "@/lib/security"
import { verifyPermissionOrError } from "@/lib/auth-permissions"

export async function GET(req: Request) {
    const session = await getSession()
    if (!session) return new NextResponse("Unauthorized", { status: 401 })

    const { searchParams } = new URL(req.url)
    const serverId = searchParams.get("serverId")
    const userId = searchParams.get("userId")

    if (!serverId) return new NextResponse("Missing serverId", { status: 400 })

    // Permission check - require canViewPunishments
    const permError = await verifyPermissionOrError(session.user, serverId, "canViewPunishments")
    if (permError) return permError

    const securityBlock = await checkSecurity(req)
    if (securityBlock) return securityBlock

    try {
        const whereClause: any = { serverId }
        if (userId) whereClause.userId = userId

        // Pagination parameters
        const limit = parseInt(searchParams.get("limit") || "30")
        const cursor = searchParams.get("cursor")

        const punishments = await prisma.punishment.findMany({
            where: whereClause,
            orderBy: { createdAt: "desc" },
            take: limit + 1, // Fetch one extra to check if there are more
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})
        })

        const hasMore = punishments.length > limit
        const items = hasMore ? punishments.slice(0, -1) : punishments
        const nextCursor = hasMore ? items[items.length - 1]?.id : null

        // Enhancement: Resolve Moderator Names via local User & Member tables
        // 1. Collect unique Moderator IDs
        const modIds = Array.from(new Set(punishments.map((p: any) => p.moderatorId).filter(Boolean))) as string[]

        // 2. Resolve Member records (either by discordId or userId)
        const discordToMemberMap = new Map<string, string>()
        const userLookupIds = new Set<string>(modIds)

        if (modIds.length > 0) {
            const members = await prisma.member.findMany({
                where: {
                    serverId,
                    OR: [
                        { discordId: { in: modIds } },
                        { userId: { in: modIds } },
                    ],
                },
                select: { discordId: true, userId: true }
            })
            members.forEach((m: any) => {
                if (m.discordId && m.userId) {
                    discordToMemberMap.set(m.discordId, m.userId)
                }
                if (m.userId) userLookupIds.add(m.userId)
            })
        }

        // 3. Fetch User Details from PostgreSQL User table
        const lookupIdList = Array.from(userLookupIds)
        let users: any[] = []
        if (lookupIdList.length > 0) {
            try {
                users = await prisma.user.findMany({
                    where: {
                        OR: [
                            { id: { in: lookupIdList } },
                            { discordId: { in: lookupIdList } },
                        ],
                    },
                })
            } catch (e) {
                console.error("User lookup error", e)
            }
        }

        // 4. Build Map: ModeratorID -> { name, avatar }
        const modMap = new Map()

        for (const modId of modIds) {
            const mappedUserId = discordToMemberMap.get(modId)
            const user = users.find(
                (u) => u.id === modId || u.discordId === modId || (mappedUserId && u.id === mappedUserId)
            )

            if (user) {
                modMap.set(modId, {
                    name: user.robloxUsername || user.globalName || user.username || "Unknown",
                    avatar: user.avatarUrl || null
                })
            } else if (modId && !modId.startsWith("user_") && isNaN(Number(modId))) {
                // Manual Roblox username from :log command
                modMap.set(modId, { name: modId, avatar: null })
            } else {
                modMap.set(modId, { name: modId || "System/Unknown", avatar: null })
            }
        }

        // 6. Enrich Response
        const enriched = items.map((p: any) => {
            const modInfo = modMap.get(p.moderatorId)
            return {
                ...p,
                moderatorName: modInfo?.name,
                moderatorAvatar: modInfo?.avatar
            }
        })

        return NextResponse.json({
            items: enriched,
            hasMore,
            nextCursor
        })
    } catch (e) {
        console.error("Punishment fetch error:", e)
        return new NextResponse("Error fetching punishments", { status: 500 })
    }
}
