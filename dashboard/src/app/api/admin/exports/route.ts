import { getSession } from "@/lib/auth-session"
import { prisma } from "@/lib/db"
import { isServerAdmin } from "@/lib/admin"
import { NextResponse } from "next/server"
import { isServerFeatureEnabled } from "@/lib/feature-flags"

export async function GET(req: Request) {
    const session = await getSession()
    if (!session) return new NextResponse("Unauthorized", { status: 401 })

    const { searchParams } = new URL(req.url)
    const serverId = searchParams.get("serverId")
    const type = searchParams.get("type") // 'shifts', 'roles', 'members'

    if (!serverId || !type) {
        return new NextResponse("Missing parameters", { status: 400 })
    }

    // Check permissions
    if (!await isServerAdmin(session.user as any, serverId)) {
        return new NextResponse("Forbidden", { status: 403 })
    }

    // Check Subscription (Requires Pro or Max)
    const canExport = await isServerFeatureEnabled('EXPORTS', serverId)
    if (!canExport) {
        return new NextResponse("Export feature requires a Pro or Max subscription.", { status: 403 })
    }

    try {
        // Prefix cells that start with formula-trigger characters to prevent injection
        // when the CSV is opened in Excel/Sheets.
        const csvCell = (value: string) =>
            /^[=+\-@\t\r]/.test(value) ? `'${value}` : value

        let csvContent = ""

        if (type === "members") {
            const members = await prisma.member.findMany({
                where: { serverId },
                include: { role: true }
            })

            // Get Discord/Roblox usernames from local User table
            const userIds: string[] = members.map((m: any) => m.userId)
            const localUsers = await prisma.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, username: true, robloxUsername: true }
            })

            const userMap = new Map(localUsers.map((u: any) => [
                u.id as string,
                {
                    roblox: u.robloxUsername || "Unknown",
                    discord: u.username || "Unknown"
                }
            ]))

            csvContent = "Roblox Username,Discord Username,Panel Role,Is Admin\n"
            members.forEach((m: any) => {
                const names = userMap.get(m.userId) || {
                    roblox: m.robloxUsername || "Unknown",
                    discord: "Unknown"
                }
                csvContent += `${csvCell(names.roblox)},${csvCell(names.discord)},${csvCell(m.role?.name || "None")},${m.isAdmin}\n`
            })

        } else if (type === "shifts") {
            const shifts = await prisma.shift.findMany({
                where: { serverId },
                orderBy: { startTime: "desc" },
                take: 500 // Limit to last 500 for performance
            })

            const userIds: string[] = Array.from(new Set(shifts.map((s: any) => s.userId)))
            const localUsers = await prisma.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, username: true, robloxUsername: true }
            })

            const userMap = new Map(localUsers.map((u: any) => [
                u.id as string,
                u.robloxUsername || u.username || "Unknown"
            ]))

            csvContent = "Roblox Username,Start Time,End Time,Duration (Seconds)\n"
            shifts.forEach((s: any) => {
                const robloxName = userMap.get(s.userId) || "Unknown"
                csvContent += `${csvCell(robloxName)},${s.startTime.toISOString()},${s.endTime ? s.endTime.toISOString() : "Active"},${s.duration || 0}\n`
            })

        } else if (type === "roles") {
            const roles = await prisma.role.findMany({
                where: { serverId },
                include: { _count: { select: { members: true } } }
            })

            csvContent = "Role Name,Discord Role ID,Member Count,Can Ban,Can Use Toolbox\n"
            roles.forEach((r: any) => {
                csvContent += `"${csvCell(r.name).replace(/"/g, '""')}",${r.discordRoleId || "None"},${r._count.members},${r.canBan},${r.canUseToolbox}\n`
            })

        } else if (type === "punishments") {
            const punishments = await prisma.punishment.findMany({
                where: { serverId },
                orderBy: { createdAt: "desc" },
                take: 1000 // Last 1000 punishments
            })

            // Build an identity map from the Member table (most accurate for Roblox usernames)
            const members = await prisma.member.findMany({
                where: { serverId },
                select: { userId: true, robloxId: true, robloxUsername: true }
            })

            const identityMap = new Map<string, string>()
            members.forEach(m => {
                if (m.userId && m.robloxUsername) identityMap.set(m.userId, m.robloxUsername)
                if (m.robloxId && m.robloxUsername) identityMap.set(m.robloxId, m.robloxUsername)
            })

            // Fallback to local User table for any missing identities
            const missingIds = Array.from(new Set([
                ...punishments.map((p: any) => p.userId),
                ...punishments.map((p: any) => p.moderatorId)
            ].filter(id => id && !identityMap.has(id))))

            if (missingIds.length > 0) {
                const localUsers = await prisma.user.findMany({
                    where: { id: { in: missingIds } },
                    select: { id: true, username: true, robloxUsername: true }
                })
                localUsers.forEach((u: any) => {
                    const display = u.robloxUsername || u.username
                    if (display) identityMap.set(u.id, display)
                })
            }

            csvContent = "User Roblox Username,Moderator Roblox Username,Type,Reason,Resolved,Created At\n"
            punishments.forEach((p: any) => {
                const userName = csvCell(identityMap.get(p.userId) || "Unknown")
                const modName = csvCell(p.moderatorId ? (identityMap.get(p.moderatorId) || "Unknown") : "System")
                const reason = csvCell((p.reason || "").replace(/"/g, '""'))
                csvContent += `${userName},${modName},${csvCell(p.type)},"${reason}",${p.resolved},${p.createdAt.toISOString()}\n`
            })

        } else {
            return new NextResponse("Invalid export type", { status: 400 })
        }

        return new NextResponse(csvContent, {
            headers: {
                "Content-Type": "text/csv",
                "Content-Disposition": `attachment; filename="butmod_${type}_export.csv"`
            }
        })
    } catch (e) {
        console.error("Export error:", e)
        return new NextResponse("Failed to generate export", { status: 500 })
    }
}
