import { SessionUser } from "@/lib/admin"

export type ConnectionVerificationResult = {
    valid: boolean
    missing: string[]
    discordUsername?: string | null
    robloxUsername?: string | null
}

/**
 * Checks if the user has a verified Discord connection.
 * Roblox OAuth is not required; Roblox identity can be linked optionally via username.
 */
export function checkConnectionRequirements(user: SessionUser | null): ConnectionVerificationResult {
    if (!user) {
        return { valid: false, missing: ["Discord"] }
    }

    const missing: string[] = []

    if (!user.discordId) missing.push("Discord")

    return {
        valid: missing.length === 0,
        missing,
        robloxUsername: user.robloxUsername,
        discordUsername: null
    }
}
