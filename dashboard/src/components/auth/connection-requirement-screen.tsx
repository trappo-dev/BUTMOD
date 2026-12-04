"use client"

import { UserButton } from "@/components/auth/user-button"

interface ConnectionRequirementScreenProps {
    missing: string[]
    discordUsername?: string | null
    robloxUsername?: string | null
}

export function ConnectionRequirementScreen({ missing, discordUsername }: ConnectionRequirementScreenProps) {
    const needsDiscord = missing.includes("Discord")

    if (!needsDiscord) return null

    return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-zinc-950 p-4 text-white font-sans">
            <div className="max-w-md w-full text-center space-y-6">
                <div>
                    <h1 className="text-3xl font-bold mb-2">Discord Connection Required</h1>
                    <p className="text-zinc-400">
                        To access BUTMOD, please sign in with your <strong>Discord</strong> account.
                    </p>
                </div>

                <div className="space-y-3 text-left">
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-zinc-900 border border-white/10">
                        <div className="h-8 w-8 rounded-full flex items-center justify-center shrink-0 bg-[#5865F2]">
                            <span className="text-xs font-bold text-white">1</span>
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="font-medium text-white">Discord</p>
                            <p className="text-xs text-zinc-500 truncate">
                                {discordUsername ? `Connected as ${discordUsername}` : "Required for staff identification and role sync"}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="bg-zinc-900 p-8 rounded-xl border border-white/10 flex flex-col items-center gap-4 shadow-xl">
                    <div className="flex flex-col items-center gap-2">
                        <div className="scale-125">
                            <UserButton afterSignOutUrl="/login" />
                        </div>
                    </div>
                    <a
                        href="/api/auth/discord"
                        className="rounded-lg bg-[#5865F2] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4752C4] transition-colors"
                    >
                        Reconnect with Discord
                    </a>
                </div>
            </div>
        </div>
    )
}
