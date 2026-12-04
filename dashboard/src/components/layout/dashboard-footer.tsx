'use client'

import { useCookieConsent } from '@/components/providers/cookie-consent-context'
import { Cookie, ExternalLink, FileText, Scale, Shield } from 'lucide-react'
import Link from 'next/link'

const TOS_URL = process.env.NEXT_PUBLIC_TERMS_URL || '/legal#terms'
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '/legal#privacy'
const SOURCE_URL = process.env.NEXT_PUBLIC_SOURCE_URL || '/legal#license'

export function DashboardFooter() {
    const { setShowBanner } = useCookieConsent()

    const handleOpenPreferences = () => {
        setShowBanner(true)
    }

    return (
        <div className="mt-12 pt-6 border-t border-zinc-800">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 text-sm text-zinc-500">
                {/* Legal & AGPL-3.0 Source Links */}
                <div className="flex flex-wrap items-center justify-center gap-4">
                    <Link
                        href={TOS_URL}
                        className="flex items-center gap-2 hover:text-zinc-300 transition-colors"
                    >
                        <FileText className="w-4 h-4" />
                        Terms of Service
                    </Link>
                    <span className="text-zinc-700">•</span>
                    <Link
                        href={PRIVACY_URL}
                        className="flex items-center gap-2 hover:text-zinc-300 transition-colors"
                    >
                        <Shield className="w-4 h-4" />
                        Privacy Policy
                    </Link>
                    <span className="text-zinc-700">•</span>
                    {SOURCE_URL.startsWith('http') ? (
                        <a
                            href={SOURCE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 hover:text-zinc-300 transition-colors"
                        >
                            <Scale className="w-4 h-4" />
                            Source (AGPL-3.0)
                            <ExternalLink className="w-3 h-3" />
                        </a>
                    ) : (
                        <Link
                            href={SOURCE_URL}
                            className="flex items-center gap-2 hover:text-zinc-300 transition-colors"
                        >
                            <Scale className="w-4 h-4" />
                            License &amp; Source (AGPL-3.0)
                        </Link>
                    )}
                </div>

                <span className="hidden sm:block text-zinc-700">•</span>

                {/* Cookie Preferences */}
                <button
                    onClick={handleOpenPreferences}
                    className="flex items-center gap-2 hover:text-zinc-300 transition-colors"
                >
                    <Cookie className="w-4 h-4" />
                    Cookie Preferences
                </button>
            </div>

            <p className="text-center text-xs text-zinc-600 mt-4">
                BUTMOD · Licensed under GNU AGPL v3.0 · Based on Project Overwatch (Atria)
            </p>
        </div>
    )
}
