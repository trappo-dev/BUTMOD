import { prisma as defaultPrisma } from "../client"

export interface LocalUserIdentity {
    userId: string
    robloxId: string | null
    robloxUsername: string | null
}

/**
 * Look up a registered BUTMOD user in PostgreSQL by their Discord ID.
 */
export async function getUserByDiscordId(
    discordId: string,
    prismaClient: any = defaultPrisma
): Promise<LocalUserIdentity | null> {
    if (!discordId) return null

    try {
        const user = await prismaClient.user.findUnique({
            where: { discordId },
            select: {
                id: true,
                robloxId: true,
                robloxUsername: true,
            },
        })

        if (!user) return null

        return {
            userId: user.id,
            robloxId: user.robloxId || null,
            robloxUsername: user.robloxUsername || null,
        }
    } catch (e) {
        console.error("User lookup error:", e)
        return null
    }
}

/**
 * Find a server member by Discord ID, matching either `discordId` directly
 * or linked `User.id` / `User.robloxId` records.
 */
export async function findMemberByDiscordId(
    prismaClient: any,
    discordId: string,
    serverId: string
) {
    const localUser = await getUserByDiscordId(discordId, prismaClient)

    const orConditions: any[] = [{ discordId }]

    if (localUser) {
        orConditions.push({ userId: localUser.userId })
        if (localUser.robloxId) {
            orConditions.push({ userId: localUser.robloxId })
        }
    }

    const member = await prismaClient.member.findFirst({
        where: {
            serverId,
            OR: orConditions,
        },
        include: {
            role: true,
            server: true,
        },
    })

    if (member && localUser?.robloxUsername && !member.robloxUsername) {
        member._robloxUsername = localUser.robloxUsername
    }

    return member
}

/**
 * Resolve the best available display/Roblox username for a Member record.
 */
export function getRobloxUsername(member: any, fallback: string): string {
    if (member._robloxUsername) return member._robloxUsername
    if (member.robloxUsername) return member.robloxUsername

    // If userId looks like a plain username (not numeric Discord/Roblox ID or CUID), use it
    if (member.userId && !/^\d+$/.test(member.userId) && !member.userId.startsWith("c")) {
        return member.userId
    }

    return fallback
}
