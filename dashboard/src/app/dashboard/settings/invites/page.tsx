import { getSession } from "@/lib/auth-session"
import { redirect } from "next/navigation"
import { Users } from "lucide-react"

export default async function InvitesPage() {
    const session = await getSession()
    if (!session) redirect("/login")

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-white mb-2">Staff Onboarding</h2>
                <p className="text-zinc-400">
                    BUTMOD uses direct Discord login. Share your dashboard URL with staff members — anyone holding your server&apos;s staff Discord role is automatically granted access after signing in with Discord.
                </p>
            </div>

            <div className="rounded-xl border border-white/5 bg-zinc-900/50 p-6 backdrop-blur-sm flex items-start gap-4">
                <div className="rounded-lg bg-indigo-500/10 p-3 text-indigo-400 shrink-0">
                    <Users className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                    <h3 className="font-medium text-white">Discord Role-Based Access</h3>
                    <p className="text-sm text-zinc-400">
                        You can configure your staff roles and permissions in each server&apos;s Admin → Roles &amp; Settings page.
                    </p>
                </div>
            </div>
        </div>
    )
}
