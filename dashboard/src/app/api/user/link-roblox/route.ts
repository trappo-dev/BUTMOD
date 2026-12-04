import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth-session"
import { verifyCsrf } from "@/lib/auth-permissions"
import { getRobloxUser } from "@/lib/roblox"
import { prisma } from "@/lib/db"

export async function POST(req: Request) {
    if (!verifyCsrf(req)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const session = await getSession()
    if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    try {
        const body = await req.json()
        const unlink = Boolean(body?.unlink)
        const username = typeof body?.username === "string" ? body.username.trim() : ""

        const userOrConditions: any[] = [{ userId: session.user.id }]
        if (session.user.discordId) {
            userOrConditions.push({ discordId: session.user.discordId })
        }

        if (unlink) {
            await prisma.user.update({
                where: { id: session.user.id },
                data: {
                    robloxId: null,
                    robloxUsername: null,
                },
            })

            await prisma.member.updateMany({
                where: { OR: userOrConditions },
                data: {
                    robloxId: null,
                    robloxUsername: null,
                },
            })

            return NextResponse.json({ success: true, robloxId: null, robloxUsername: null })
        }

        if (!username || username.length < 3 || username.length > 20 || !/^[a-zA-Z0-9_]+$/.test(username)) {
            return NextResponse.json(
                { error: "Please enter a valid Roblox username (3–20 alphanumeric/underscore characters)." },
                { status: 400 }
            )
        }

        const robloxUser = await getRobloxUser(username)
        if (!robloxUser) {
            return NextResponse.json(
                { error: `Roblox user "${username}" not found.` },
                { status: 404 }
            )
        }

        const robloxIdStr = String(robloxUser.id)

        await prisma.user.update({
            where: { id: session.user.id },
            data: {
                robloxId: robloxIdStr,
                robloxUsername: robloxUser.name,
            },
        })

        await prisma.member.updateMany({
            where: { OR: userOrConditions },
            data: {
                robloxId: robloxIdStr,
                robloxUsername: robloxUser.name,
            },
        })

        return NextResponse.json({
            success: true,
            robloxId: robloxIdStr,
            robloxUsername: robloxUser.name,
        })
    } catch (error) {
        console.error("[Link Roblox] Error:", error)
        return NextResponse.json({ error: "Failed to update Roblox profile." }, { status: 500 })
    }
}
