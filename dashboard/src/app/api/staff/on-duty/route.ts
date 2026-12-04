import { prisma } from "@/lib/db"
import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth-session"
import { isServerMember } from "@/lib/admin"

export async function GET(req: Request) {
    const session = await getSession()
    if (!session) return new NextResponse("Unauthorized", { status: 401 })

    const { searchParams } = new URL(req.url)
    const serverId = searchParams.get("serverId")

    if (!serverId) return new NextResponse("Missing serverId", { status: 400 })

    // Verify user is a member of this server
    if (!await isServerMember(session.user as any, serverId)) {
        return new NextResponse("Forbidden: Access denied to this server", { status: 403 })
    }

    try {
        // 1. Get active shifts
        const activeShifts = await prisma.shift.findMany({
            where: {
                serverId,
                endTime: null
            },
            select: {
                userId: true,
                startTime: true
            }
        })

        if (activeShifts.length === 0) {
            return NextResponse.json([])
        }

        // 2. Fetch user details from local User table
        const userIds = Array.from(new Set(activeShifts.map((s: any) => s.userId))) as string[]

        const dbUsers = userIds.length > 0
            ? await prisma.user.findMany({
                  where: {
                      OR: [
                          { id: { in: userIds } },
                          { discordId: { in: userIds } },
                      ],
                  },
              })
            : []

        // 3. Map active shifts to users (ensures we show everyone we can find)
        const staffOnDuty = activeShifts.map((shift: any) => {
            const user = dbUsers.find((u: any) => u.id === shift.userId || u.discordId === shift.userId)
            if (!user) return null

            return {
                userId: user.id,
                name: user.globalName || user.username || "Staff",
                username: user.username,
                robloxUsername: user.robloxUsername || user.username || "Unknown",
                imageUrl: user.avatarUrl || null,
                shiftStart: shift?.startTime
            }
        }).filter(Boolean)

        return NextResponse.json(staffOnDuty)

    } catch (error) {
        console.error("Failed to fetch on-duty staff:", error)
        return new NextResponse("Internal Server Error", { status: 500 })
    }
}