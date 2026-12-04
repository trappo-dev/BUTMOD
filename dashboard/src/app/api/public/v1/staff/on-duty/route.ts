import { prisma } from "@/lib/db"
import { validatePublicApiKey, withRateLimit, resolveServer, logApiAccess } from "@/lib/public-auth"
import { NextResponse } from "next/server"
import { withHttpMetrics } from "@/lib/http-metrics"

export const GET = withHttpMetrics("public/v1/staff/on-duty", async (req: Request) => {
    const auth = await validatePublicApiKey()
    if (!auth.valid) return withRateLimit(NextResponse.json({ error: auth.error }, { status: auth.status || 401 }), auth)

    const { searchParams } = new URL(req.url)
const server = await resolveServer(auth.apiKey)
    if (!server) {
        return withRateLimit(NextResponse.json({ error: "Server not found" }, { status: 404 }), auth)
    }

    try {
        const activeShifts = await prisma.shift.findMany({
            where: { serverId: server.id, endTime: null },
            select: { userId: true, startTime: true }
        })

        if (activeShifts.length === 0) return withRateLimit(NextResponse.json([]), auth)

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

        const staffOnDuty = activeShifts.map((shift: any) => {
            const user = dbUsers.find((u: any) => u.id === shift.userId || u.discordId === shift.userId)
            if (!user) return null

            return {
                userId: user.id,
                name: user.globalName || user.username || "Staff",
                robloxUsername: user.robloxUsername || user.username || "Unknown",
                robloxId: user.robloxId || null,
                imageUrl: user.avatarUrl || null,
                shiftStart: shift.startTime
            }
        }).filter(Boolean)

        await logApiAccess(auth.apiKey, "PUBLIC_STAFF_COLLECTED", `Server: ${server.name}`)
        return withRateLimit(NextResponse.json(staffOnDuty), auth)
    } catch (e) {
        console.error("Public Staff API Error:", e)
        return withRateLimit(NextResponse.json({ error: "Internal Error" }, { status: 500 }), auth)
    }
})