import { prisma } from '@/lib/db'
import { isSuperAdmin } from '@/lib/admin'
import { getSession } from '@/lib/auth-session'

export type ServerPlan = 'free' | 'butmod-pro' | 'butmod-max'
export type UserPlan = 'free' | 'butmod-pro-user' | 'butmod-pro' | 'butmod-max'

export interface PlanLimits {
    forms: number
    automations: number
    apiRateLimit: number
    hasRaidDetection: boolean
    hasRaidAutoActions: boolean
    hasExports: boolean
    hasVision: boolean
    hasWhiteLabel: boolean
}

const SERVER_LIMITS: Record<ServerPlan, PlanLimits> = {
    'free': {
        forms: 5,
        automations: 5,
        apiRateLimit: 100,
        hasRaidDetection: false,
        hasRaidAutoActions: false,
        hasExports: false,
        hasVision: false,
        hasWhiteLabel: false
    },
    'butmod-pro': {
        forms: 25,
        automations: 15,
        apiRateLimit: 5000,
        hasRaidDetection: true,
        hasRaidAutoActions: false,
        hasExports: false,
        hasVision: false,
        hasWhiteLabel: false
    },
    'butmod-max': {
        forms: 1_000_000_000,
        automations: 1_000_000_000,
        apiRateLimit: 1_000_000_000,
        hasRaidDetection: true,
        hasRaidAutoActions: true,
        hasExports: true,
        hasVision: true,
        hasWhiteLabel: true
    }
}

/**
 * Get the current user's personal plan from the local User table
 */
export async function getUserPlan(userId?: string): Promise<{ plan: UserPlan, linkedServerId?: string }> {
    let targetUserId = userId
    if (!targetUserId) {
        const session = await getSession()
        targetUserId = session?.user?.id
    }

    if (!targetUserId) return { plan: 'free' }

    try {
        const user = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { subscriptionPlan: true, linkedServerId: true }
        })

        const validPlans = ['butmod-pro-user', 'butmod-pro', 'butmod-max']
        const plan = user?.subscriptionPlan && validPlans.includes(user.subscriptionPlan)
            ? user.subscriptionPlan
            : 'free'

        return {
            plan: plan as UserPlan,
            linkedServerId: user?.linkedServerId || undefined
        }
    } catch {
        return { plan: 'free' }
    }
}

/**
 * Get a server's subscription plan and limits
 */
export async function getServerPlan(serverId: string): Promise<{ plan: ServerPlan } & PlanLimits> {
    const server = await prisma.server.findUnique({
        where: { id: serverId },
        select: { subscriptionPlan: true }
    })

    const plan = (server?.subscriptionPlan as ServerPlan) || 'free'
    return { plan, ...SERVER_LIMITS[plan] }
}

/**
 * Check if user can access Vision
 * Vision requires: Pro User plan OR member of a server with Max plan
 */
export async function canAccessVision(userId: string, checkServerId?: string): Promise<boolean> {
    const { plan: userPlan } = await getUserPlan(userId)
    if (userPlan === 'butmod-pro-user') return true

    const memberServers = await prisma.member.findMany({
        where: {
            OR: [
                { discordId: userId },
                { userId: userId }
            ]
        },
        include: { server: true }
    })

    for (const member of memberServers) {
        if (member.server.subscriptionPlan === 'butmod-max') {
            return true
        }
    }

    if (checkServerId) {
        const { plan } = await getServerPlan(checkServerId)
        if (plan === 'butmod-max') return true
    }

    return false
}

/**
 * Check if server is at limit for a resource
 */
export async function checkLimit(
    serverId: string,
    resource: 'forms' | 'automations'
): Promise<{ allowed: boolean; current: number; max: number }> {
    const limits = await getServerPlan(serverId)
    const max = limits[resource]

    let current = 0
    if (resource === 'forms') {
        current = await prisma.form.count({ where: { serverId } })
    } else if (resource === 'automations') {
        current = await prisma.automation.count({ where: { serverId } })
    }

    return { allowed: current < max, current, max }
}

/**
 * Link a user's subscription to a server
 */
export async function linkSubscriptionToServer(
    userId: string,
    serverId: string,
    plan: 'butmod-pro' | 'butmod-max',
    discordId?: string
): Promise<{ success: boolean; error?: string }> {
    const isSuper = isSuperAdmin({ id: userId, discordId } as any)

    if (!isSuper) {
        const membership = await prisma.member.findFirst({
            where: { serverId, OR: [{ userId }, { discordId: userId }] },
            select: { id: true }
        })
        if (!membership) {
            return { success: false, error: "You are not a member of that server" }
        }
    }

    if (!isSuper) {
        await prisma.server.updateMany({
            where: { subscriberUserId: userId },
            data: {
                subscriberUserId: null,
                subscriptionPlan: null
            }
        })
    }

    await prisma.server.update({
        where: { id: serverId },
        data: {
            subscriberUserId: userId,
            subscriptionPlan: plan
        }
    })

    await prisma.user.update({
        where: { id: userId },
        data: { linkedServerId: serverId }
    }).catch(() => {})

    return { success: true }
}

/**
 * Unlink a user's subscription from their server
 */
export async function unlinkSubscription(userId: string): Promise<void> {
    await prisma.server.updateMany({
        where: { subscriberUserId: userId },
        data: {
            subscriberUserId: null,
            subscriptionPlan: null
        }
    })

    await prisma.user.update({
        where: { id: userId },
        data: { linkedServerId: null }
    }).catch(() => {})
}

/**
 * Superadmin: Grant subscription to a server
 */
export async function adminGrantServerPlan(
    adminUserId: string,
    serverId: string,
    plan: ServerPlan,
    adminDiscordId?: string
): Promise<{ success: boolean; error?: string }> {
    if (!isSuperAdmin({ id: adminUserId, discordId: adminDiscordId } as any)) {
        return { success: false, error: 'Unauthorized' }
    }

    await prisma.server.update({
        where: { id: serverId },
        data: {
            subscriptionPlan: plan === 'free' ? null : plan,
            subscriberUserId: plan === 'free' ? null : `admin:${adminUserId}`
        }
    })

    return { success: true }
}

/**
 * Superadmin: Grant Pro User to a user (by User ID or Discord ID)
 */
export async function adminGrantUserPlan(
    adminUserId: string,
    targetUserId: string,
    plan: UserPlan,
    adminDiscordId?: string
): Promise<{ success: boolean; error?: string }> {
    if (!isSuperAdmin({ id: adminUserId, discordId: adminDiscordId } as any)) {
        return { success: false, error: 'Unauthorized' }
    }

    const target = await prisma.user.findFirst({
        where: { OR: [{ id: targetUserId }, { discordId: targetUserId }] },
        select: { id: true }
    })

    if (!target) {
        return { success: false, error: 'User not found' }
    }

    await prisma.user.update({
        where: { id: target.id },
        data: {
            subscriptionPlan: plan === 'free' ? null : plan
        }
    })

    return { success: true }
}

/**
 * Get servers a user can link their subscription to
 */
export async function getServersForLinking(userId: string) {
    const members = await prisma.member.findMany({
        where: {
            OR: [
                { discordId: userId },
                { userId: userId }
            ]
        },
        include: { server: true }
    })

    return members.map((m: any) => ({
        id: m.server.id,
        name: m.server.customName || m.server.name,
        currentPlan: m.server.subscriptionPlan || 'free',
        isLinkedToMe: m.server.subscriberUserId === userId
    }))
}
