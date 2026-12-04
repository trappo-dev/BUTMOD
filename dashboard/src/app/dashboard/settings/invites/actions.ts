"use server"

import { getSession } from "@/lib/auth-session"

export async function createInvitation(_prevState: any, _formData: FormData) {
    const session = await getSession()
    if (!session) return { message: "Unauthorized" }

    return {
        message: "Staff members sign in directly with Discord and are automatically added based on your Discord server roles.",
        success: false,
    }
}

export async function revokeInvitation(_invitationId: string) {
    const session = await getSession()
    if (!session) return { message: "Unauthorized" }
    return { message: "Email invitations are disabled; access is managed via Discord roles." }
}
