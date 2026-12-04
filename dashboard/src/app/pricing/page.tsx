import { ArrowLeft, Check, Crown, Shield, Zap } from "lucide-react"
import Link from "next/link"
import { isFeatureEnabled } from "@/lib/feature-flags"
import { redirect } from "next/navigation"

export const metadata = {
    title: "Pricing | BUTMOD",
    description: "Plans and feature tiers for BUTMOD"
}

const PLANS = [
    {
        name: "Free",
        badge: "Starter",
        icon: Shield,
        description: "Essential moderation tools for ER:LC communities.",
        features: [
            "Real-time mod panel & live logs (SSE)",
            "Up to 5 custom forms",
            "Up to 5 automations",
            "250 public API requests / day",
            "30-day data retention",
        ],
    },
    {
        name: "BUTMOD Pro",
        badge: "Pro",
        icon: Zap,
        description: "Enhanced automation and raid protection for active servers.",
        features: [
            "Up to 25 custom forms",
            "Up to 15 automations",
            "Raid Detection alerts",
            "5,000 public API requests / day",
            "180-day data retention",
        ],
    },
    {
        name: "BUTMOD Max",
        badge: "Max",
        icon: Crown,
        description: "Full platform capabilities with unlimited resources.",
        features: [
            "Unlimited custom forms & automations",
            "Raid Detection & Auto-Actions",
            "CSV Data Exports & Vision Desktop Access",
            "White-label Discord bot support",
            "1,095-day data retention",
        ],
    },
]

export default async function PricingPage() {
    const isEnabled = await isFeatureEnabled('PRICING_PAGE')
    if (!isEnabled) {
        redirect("/")
    }

    return (
        <div className="min-h-screen bg-[#0a0a0a] text-white">
            {/* Header */}
            <header className="border-b border-[#222]">
                <div className="max-w-6xl mx-auto px-4 py-4 flex items-center gap-4">
                    <Link
                        href="/"
                        className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back
                    </Link>
                </div>
            </header>

            {/* Hero */}
            <section className="py-20 px-4 text-center max-w-6xl mx-auto">
                <h1 className="text-5xl font-bold mb-4 bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-transparent">
                    Platform Feature Tiers
                </h1>
                <p className="text-xl text-zinc-400 max-w-2xl mx-auto mb-12">
                    Self-hosted instances can assign any server or user tier directly from the Superadmin panel (<code className="text-zinc-300">/admin/super</code>).
                </p>

                <div className="grid gap-6 md:grid-cols-3 text-left">
                    {PLANS.map((plan) => (
                        <div key={plan.name} className="rounded-2xl border border-[#2a2a2a] bg-[#141416] p-6 flex flex-col">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-lg font-bold text-white flex items-center gap-2">
                                    <plan.icon className="h-5 w-5 text-indigo-400" />
                                    {plan.name}
                                </span>
                                <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-400">
                                    {plan.badge}
                                </span>
                            </div>
                            <p className="text-sm text-zinc-400 mb-6">{plan.description}</p>
                            <ul className="space-y-3 text-sm text-zinc-300 flex-1">
                                {plan.features.map((f) => (
                                    <li key={f} className="flex items-start gap-2">
                                        <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                                        <span>{f}</span>
                                    </li>
                                ))}
                            </ul>
                            <Link
                                href="/dashboard"
                                className="mt-8 block w-full text-center rounded-xl bg-indigo-500 hover:bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                            >
                                Open Dashboard
                            </Link>
                        </div>
                    ))}
                </div>
            </section>

            {/* Footer */}
            <footer className="py-8 border-t border-[#222] text-center text-zinc-500 text-sm">
                <p>BUTMOD · Licensed under GNU AGPL v3.0 · Based on Project Overwatch</p>
            </footer>
        </div>
    )
}
