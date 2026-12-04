import { DiscordLoginCard } from "@/components/auth/discord-login-card"

export default function LoginPage() {
    return (
        <div className="relative flex min-h-screen flex-col items-center justify-center bg-zinc-950 p-4 font-sans text-zinc-100">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/40 via-zinc-950 to-zinc-950" />

            <div className="relative z-10 flex w-full flex-col items-center gap-6">
                <DiscordLoginCard />

                <div className="max-w-sm text-center text-sm text-zinc-400">
                    Don&apos;t have access yet? Join your community&apos;s Discord server with the staff role.
                </div>
            </div>
        </div>
    )
}
