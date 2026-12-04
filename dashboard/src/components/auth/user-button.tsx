"use client"

import { useEffect, useRef, useState } from "react"
import { LogOut, User as UserIcon } from "lucide-react"
import { useAuthUser } from "@/components/providers/auth-provider"

interface UserButtonProps {
    afterSignOutUrl?: string
    appearance?: {
        elements?: {
            userButtonAvatarBox?: string
            avatarBox?: string
        }
    }
}

export function UserButton({ afterSignOutUrl = "/", appearance }: UserButtonProps) {
    const { user, signOut } = useAuthUser()
    const [open, setOpen] = useState(false)
    const menuRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setOpen(false)
            }
        }
        document.addEventListener("mousedown", handleClickOutside)
        return () => document.removeEventListener("mousedown", handleClickOutside)
    }, [])

    const sizeCls =
        appearance?.elements?.userButtonAvatarBox ||
        appearance?.elements?.avatarBox ||
        "h-9 w-9"

    if (!user) return null

    return (
        <div className="relative" ref={menuRef}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-label="Account menu"
                className={`${sizeCls} overflow-hidden rounded-full border border-white/10 bg-zinc-800 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-indigo-500`}
            >
                {user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.image} alt={user.username || "User"} className="h-full w-full object-cover" />
                ) : (
                    <span className="flex h-full w-full items-center justify-center text-zinc-400">
                        <UserIcon className="h-4 w-4" />
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-white/10 bg-[#18181b] p-2 shadow-2xl">
                    <div className="border-b border-white/5 px-3 py-2">
                        <p className="truncate text-sm font-semibold text-white">
                            {user.name || user.username || "Discord User"}
                        </p>
                        {user.username && (
                            <p className="truncate text-xs text-zinc-400">@{user.username}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => signOut(afterSignOutUrl)}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-zinc-300 transition-colors hover:bg-red-500/10 hover:text-red-400"
                    >
                        <LogOut className="h-4 w-4" />
                        Sign Out
                    </button>
                </div>
            )}
        </div>
    )
}
