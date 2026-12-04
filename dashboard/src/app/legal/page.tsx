import Link from "next/link"
import { ArrowLeft, FileText, Scale, Shield } from "lucide-react"

export const metadata = {
    title: "Legal & License | BUTMOD",
    description: "Terms of Service, Privacy Policy, and GNU AGPL v3.0 License for BUTMOD",
}

export default function LegalPage() {
    const sourceUrl = process.env.NEXT_PUBLIC_SOURCE_URL || ""

    return (
        <div className="min-h-screen bg-[#0a0a0a] text-zinc-200">
            <header className="border-b border-zinc-800">
                <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back to BUTMOD
                    </Link>
                    <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
                        GNU AGPL v3.0
                    </span>
                </div>
            </header>

            <main className="mx-auto max-w-4xl space-y-12 px-6 py-12">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-white">
                        BUTMOD — Legal &amp; Open-Source Notice
                    </h1>
                    <p className="mt-2 text-sm text-zinc-400">
                        Last updated: 2026-12-01
                    </p>
                </div>

                {/* License Section (AGPL-3.0 Compliance) */}
                <section id="license" className="rounded-2xl border border-indigo-500/20 bg-indigo-500/5 p-6">
                    <div className="mb-3 flex items-center gap-2.5 text-indigo-400">
                        <Scale className="h-5 w-5" />
                        <h2 className="text-lg font-bold text-white">
                            GNU Affero General Public License v3.0 (AGPL-3.0)
                        </h2>
                    </div>
                    <div className="space-y-3 text-sm leading-relaxed text-zinc-300">
                        <p>
                            <strong>BUTMOD</strong> is free, open-source software licensed under the{" "}
                            <a
                                href="https://www.gnu.org/licenses/agpl-3.0.html"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-indigo-400 underline hover:text-indigo-300"
                            >
                                GNU Affero General Public License v3.0 (AGPL-3.0)
                            </a>.
                        </p>
                        <p>
                            This software is a modified derivative work based on{" "}
                            <a
                                href="https://github.com/atriasfty/p-ow"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-indigo-400 underline hover:text-indigo-300"
                            >
                                Project Overwatch (POW)
                            </a>{" "}
                            by the Atria Team, rebranded and adapted for BUTMOD on 2026-12-01.
                            There is NO WARRANTY for this program, to the extent permitted by applicable law.
                        </p>
                        {sourceUrl ? (
                            <p>
                                Under Section 13 of the AGPL-3.0, you may obtain the Corresponding Source code for this
                                network service at:{" "}
                                <a
                                    href={sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono text-indigo-400 underline hover:text-indigo-300"
                                >
                                    {sourceUrl}
                                </a>
                            </p>
                        ) : (
                            <p className="text-zinc-400">
                                Under Section 13 of the AGPL-3.0, the operator of this instance must configure{" "}
                                <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs">NEXT_PUBLIC_SOURCE_URL</code>{" "}
                                to link to the Corresponding Source repository or archive for this deployment.
                            </p>
                        )}
                    </div>
                </section>

                {/* Terms of Service */}
                <section id="terms" className="space-y-4">
                    <div className="flex items-center gap-2.5">
                        <FileText className="h-5 w-5 text-zinc-400" />
                        <h2 className="text-2xl font-bold text-white">Terms of Service</h2>
                    </div>
                    <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 text-sm leading-relaxed text-zinc-300">
                        <p>
                            By accessing or using <strong>BUTMOD</strong>, you agree to comply with these Terms of Service
                            and the rules of the Emergency Response: Liberty County (ER:LC) community operating this instance.
                        </p>
                        <ul className="list-disc space-y-1.5 pl-5 text-zinc-400">
                            <li>You must be at least 13 years of age and hold valid Roblox and Discord accounts.</li>
                            <li>You agree not to abuse moderation actions, spam automations, or attempt unauthorized access.</li>
                            <li>BUTMOD integrates with third-party services including Discord, Roblox, and the PRC API.</li>
                            <li>The service is provided &quot;AS IS&quot; without warranties of any kind.</li>
                        </ul>
                    </div>
                </section>

                {/* Privacy Policy */}
                <section id="privacy" className="space-y-4">
                    <div className="flex items-center gap-2.5">
                        <Shield className="h-5 w-5 text-zinc-400" />
                        <h2 className="text-2xl font-bold text-white">Privacy Policy</h2>
                    </div>
                    <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 text-sm leading-relaxed text-zinc-300">
                        <p>
                            <strong>BUTMOD</strong> processes only the data required to operate moderation, shift tracking,
                            and Discord synchronization for your community:
                        </p>
                        <ul className="list-disc space-y-1.5 pl-5 text-zinc-400">
                            <li><strong>Authentication (Discord OAuth2):</strong> Discord ID, username, and avatar (plus optional Roblox username if linked manually).</li>
                            <li><strong>Game &amp; Moderation Logs (PRC API):</strong> Player join/leave events, kill logs, commands, mod calls, and staff punishments.</li>
                            <li><strong>Security Logs:</strong> IP addresses and request audit records for abuse prevention.</li>
                            <li><strong>Analytics (optional):</strong> If enabled by the operator via PostHog, you can accept or decline analytics cookies via Cookie Preferences.</li>
                        </ul>
                    </div>
                </section>
            </main>
        </div>
    )
}
