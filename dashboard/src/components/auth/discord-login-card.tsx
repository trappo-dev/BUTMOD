"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useUser } from "@/components/providers/auth-provider"
import { Loader2, AlertCircle } from "lucide-react"

function sanitizeRedirectUrl(raw: string | null): string {
    if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
        return "/dashboard"
    }
    return raw
}

function DiscordIcon({ className = "" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
    )
}

const ERROR_MESSAGES: Record<string, string> = {
    access_denied: "Discord login was cancelled.",
    invalid_oauth_state: "Login session expired. Please try again.",
    oauth_not_configured: "Discord OAuth2 is not configured on the server (missing CLIENT_ID or DISCORD_CLIENT_SECRET).",
    token_exchange_failed: "Failed to exchange Discord authorization code. Check your Redirect URI and Client Secret.",
    discord_profile_failed: "Could not load your Discord profile.",
    oauth_callback_error: "An unexpected error occurred during Discord login.",
}

function DiscordLoginInner() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { isSignedIn, isLoaded } = useUser()
    const [isRedirecting, setIsRedirecting] = useState(false)

    const redirectUrl = sanitizeRedirectUrl(searchParams.get("redirect_url"))
    const errorCode = searchParams.get("error")
    const errorMessage = errorCode ? (ERROR_MESSAGES[errorCode] || `Discord login error: ${errorCode}`) : null

    useEffect(() => {
        if (isLoaded && isSignedIn) {
            router.replace(redirectUrl)
        }
    }, [isLoaded, isSignedIn, redirectUrl, router])

    const handleDiscordLogin = () => {
        setIsRedirecting(true)
        window.location.href = `/api/auth/discord?redirect_url=${encodeURIComponent(redirectUrl)}`
    }

    return (
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-900/80 p-8 shadow-2xl backdrop-blur-xl">
            <div className="mb-6 flex flex-col items-center text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="BUTMOD" className="mb-4 h-14 w-14 rounded-xl object-contain" />
                <h1 className="text-2xl font-bold tracking-tight text-white">Sign in to BUTMOD</h1>
                <p className="mt-2 text-sm text-zinc-400">
                    Connect directly with your Discord account. No Roblox authentication required.
                </p>
            </div>

            {errorMessage && (
                <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-left text-xs text-red-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{errorMessage}</span>
                </div>
            )}

            <button
                type="button"
                onClick={handleDiscordLogin}
                disabled={isRedirecting}
                className="flex w-full items-center justify-center gap-3 rounded-xl bg-[#5865F2] px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#5865F2]/25 transition-all hover:bg-[#4752C4] disabled:cursor-not-allowed disabled:opacity-60"
            >
                {isRedirecting ? (
                    <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Connecting to Discord…
                    </>
                ) : (
                    <>
                        <DiscordIcon className="h-5 w-5" />
                        Continue with Discord
                    </>
                )}
            </button>

            <p className="mt-5 text-center text-xs text-zinc-500">
                Your Discord servers and staff roles are synced automatically after login.
            </p>
        </div>
    )
}

export function DiscordLoginCard() {
    return (
        <Suspense
            fallback={
                <div className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-900/80 p-8 text-center text-sm text-zinc-400">
                    Loading sign-in…
                </div>
            }
        >
            <DiscordLoginInner />
        </Suspense>
    )
}
