import { prisma } from "./db"

/**
 * Normalizes a local PostgreSQL User record into the shared identity shape
 * expected by dashboard UI tables and admin endpoints.
 */
export function extractUserIdentities(user: any) {
    return {
        id: user.id as string,
        username: (user.username || null) as string | null,
        name: (user.globalName || user.username || null) as string | null,
        image: (user.avatarUrl || "") as string,
        discordId: (user.discordId || undefined) as string | undefined,
        discordUsername: (user.username || undefined) as string | undefined,
        robloxId: (user.robloxId || undefined) as string | undefined,
        robloxUsername: (user.robloxUsername || undefined) as string | undefined,
        createdAt: user.createdAt,
    }
}

/**
 * Find a local User by their Roblox ID.
 */
export async function getUserByRobloxId(robloxId: string): Promise<{
    userId: string
    discordId: string | null
} | null> {
    try {
        const user = await prisma.user.findFirst({
            where: { robloxId },
            select: { id: true, discordId: true },
        })
        if (!user) return null
        return { userId: user.id, discordId: user.discordId }
    } catch (e: any) {
        console.error("[USER-LOOKUP] Error looking up user by Roblox ID:", e.message)
        return null
    }
}

/**
 * Find a Member by Roblox ID inside a specific server.
 */
export async function findMemberByRobloxId(serverId: string, robloxId: string) {
    // Fast path: Member row already stores robloxId directly
    const directMember = await prisma.member.findFirst({
        where: { serverId, robloxId },
        include: { role: true },
    })
    if (directMember) {
        return {
            member: directMember,
            userId: directMember.userId,
            discordId: directMember.discordId || null,
            possibleUserIds: [
                robloxId,
                directMember.userId,
                ...(directMember.discordId ? [directMember.discordId] : []),
            ],
        }
    }

    const possibleUserIds: string[] = [robloxId]
    const localUser = await getUserByRobloxId(robloxId)

    if (localUser) {
        possibleUserIds.push(localUser.userId)
        if (localUser.discordId) {
            possibleUserIds.push(localUser.discordId)
        }
    }

    const member = await prisma.member.findFirst({
        where: {
            serverId,
            OR: [
                { userId: { in: possibleUserIds } },
                { discordId: { in: possibleUserIds } },
                { robloxId },
            ],
        },
        include: { role: true },
    })

    // Backfill robloxId on the member record if missing
    if (member && !member.robloxId) {
        prisma.member
            .update({
                where: { id: member.id },
                data: { robloxId },
            })
            .catch(() => {})
    }

    return {
        member,
        userId: localUser?.userId || null,
        discordId: localUser?.discordId || null,
        possibleUserIds,
    }
}
