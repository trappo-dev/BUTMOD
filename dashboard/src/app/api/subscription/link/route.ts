import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth-session"
import {
    linkSubscriptionToServer,
    unlinkSubscription,
    getServersForLinking,
    getUserPlan
} from "@/lib/subscription"
import { isSuperAdmin } from "@/lib/admin"
import { verifyCsrf } from "@/lib/auth-permissions"

// Get servers available for linking
export async function GET() {
    try {
        const session = await getSession()
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        }
        const userId = session.user.id

        const userPlan = await getUserPlan(userId)
        const servers = await getServersForLinking(userId)
        const isSuper = isSuperAdmin(session.user as any)

        return NextResponse.json({
            userPlan: isSuper ? 'butmod-max' : userPlan.plan,
            linkedServerId: userPlan.linkedServerId,
            servers,
            isSuperAdmin: isSuper
        })
    } catch (error) {
        console.error("[Subscription Link] GET Error:", error)
        return NextResponse.json({ error: "Internal error" }, { status: 500 })
    }
}

// Link subscription to a server
export async function POST(req: Request) {
    if (!verifyCsrf(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    try {
        const session = await getSession()
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        }
        const userId = session.user.id

        const { serverId, plan } = await req.json()

        if (!serverId || !plan) {
            return NextResponse.json({ error: "Missing serverId or plan" }, { status: 400 })
        }

        if (!['butmod-pro', 'butmod-max'].includes(plan)) {
            return NextResponse.json({ error: "Invalid plan" }, { status: 400 })
        }

        const isSuper = isSuperAdmin(session.user as any)

        if (!isSuper) {
            const userPlan = await getUserPlan(userId)

            if (userPlan.plan !== plan && userPlan.plan !== 'butmod-max') {
                return NextResponse.json({ error: `You do not have an active ${plan} subscription to link.` }, { status: 403 })
            }
        }

        const result = await linkSubscriptionToServer(userId, serverId, plan as any, session.user.discordId)

        if (!result.success) {
            return NextResponse.json({ error: result.error }, { status: 400 })
        }

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("[Subscription Link] POST Error:", error)
        return NextResponse.json({ error: "Internal error" }, { status: 500 })
    }
}

// Unlink subscription from server
export async function DELETE(req: Request) {
    if (!verifyCsrf(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    try {
        const session = await getSession()
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        }
        const userId = session.user.id

        const { searchParams } = new URL(req.url)
        const serverId = searchParams.get("serverId")

        if (serverId) {
            const { prisma } = await import("@/lib/db")
            await prisma.server.update({
                where: { id: serverId, subscriberUserId: userId },
                data: {
                    subscriberUserId: null,
                    subscriptionPlan: null
                }
            }).catch(() => {})
        } else {
            await unlinkSubscription(userId)
        }

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("[Subscription Link] DELETE Error:", error)
        return NextResponse.json({ error: "Internal error" }, { status: 500 })
    }
}
