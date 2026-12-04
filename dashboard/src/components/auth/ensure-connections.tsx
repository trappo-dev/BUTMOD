"use client"

import { useUser } from "@/components/providers/auth-provider"
import { ConnectionRequirementScreen } from "@/components/auth/connection-requirement-screen"

export function EnsureConnections({ children }: { children: React.ReactNode }) {
    const { user, isLoaded } = useUser()

    if (!isLoaded) return <>{children}</>
    if (!user) return <>{children}</>

    if (!user.discordId) {
        return (
            <ConnectionRequirementScreen
                missing={["Discord"]}
                discordUsername={null}
            />
        )
    }

    return <>{children}</>
}

// Re-export with legacy name for backwards compatibility
export { EnsureConnections as EnsureDiscordConnection }
