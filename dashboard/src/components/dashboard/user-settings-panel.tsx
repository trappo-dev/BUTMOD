"use client"

import { useState, useTransition } from "react"
import { Settings, X, Laptop, Trash2, Loader2, Gamepad2, Check } from "lucide-react"
import { revokeDevice } from "@/lib/actions/vision-devices"
import { ConfirmModal } from "@/components/ui/confirm-modal"
import { apiFetch } from "@/lib/api-fetch"

export interface VisionDeviceSummary {
    id: string
    deviceName: string | null
    createdAt: string
    lastUsedAt: string | null
}

export function UserSettingsPanel({
    devices,
    initialRobloxUsername = null,
}: {
    devices: VisionDeviceSummary[]
    initialRobloxUsername?: string | null
}) {
    const [isOpen, setIsOpen] = useState(false)

    return (
        <>
            <button
                onClick={() => setIsOpen(true)}
                aria-label="Settings"
                className="rounded-lg p-2.5 text-zinc-400 hover:bg-white/5 hover:text-white transition-colors border border-white/5"
            >
                <Settings className="h-4 w-4" />
            </button>

            {isOpen && (
                <SettingsModal
                    devices={devices}
                    initialRobloxUsername={initialRobloxUsername}
                    onClose={() => setIsOpen(false)}
                />
            )}
        </>
    )
}

function SettingsModal({
    devices,
    initialRobloxUsername,
    onClose,
}: {
    devices: VisionDeviceSummary[]
    initialRobloxUsername: string | null
    onClose: () => void
}) {
    const [linkedUsername, setLinkedUsername] = useState<string | null>(initialRobloxUsername)
    const [robloxInput, setRobloxInput] = useState(initialRobloxUsername || "")
    const [savingRoblox, setSavingRoblox] = useState(false)
    const [robloxMsg, setRobloxMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null)

    const handleSaveRoblox = async (e: React.FormEvent) => {
        e.preventDefault()
        setSavingRoblox(true)
        setRobloxMsg(null)
        try {
            const res = await apiFetch("/api/user/link-roblox", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: robloxInput.trim() }),
            })
            const data = await res.json()
            if (!res.ok) {
                setRobloxMsg({ type: "err", text: data.error || "Failed to link Roblox username." })
            } else {
                setLinkedUsername(data.robloxUsername)
                setRobloxInput(data.robloxUsername || "")
                setRobloxMsg({ type: "ok", text: `Linked to ${data.robloxUsername}` })
            }
        } catch {
            setRobloxMsg({ type: "err", text: "Network error while saving." })
        } finally {
            setSavingRoblox(false)
        }
    }

    const handleUnlinkRoblox = async () => {
        setSavingRoblox(true)
        setRobloxMsg(null)
        try {
            const res = await apiFetch("/api/user/link-roblox", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ unlink: true }),
            })
            if (res.ok) {
                setLinkedUsername(null)
                setRobloxInput("")
                setRobloxMsg({ type: "ok", text: "Roblox username unlinked." })
            } else {
                const data = await res.json()
                setRobloxMsg({ type: "err", text: data.error || "Failed to unlink." })
            }
        } catch {
            setRobloxMsg({ type: "err", text: "Network error while unlinking." })
        } finally {
            setSavingRoblox(false)
        }
    }

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-lg bg-[#1a1a1a] rounded-2xl border border-[#333] overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
                <div className="flex items-center justify-between p-6 border-b border-white/5">
                    <h3 className="text-lg font-bold text-white tracking-tight">Settings</h3>
                    <button
                        onClick={onClose}
                        aria-label="Close settings"
                        className="p-2 hover:bg-white/5 rounded-lg transition-colors text-zinc-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="p-6 max-h-[70vh] overflow-y-auto space-y-6">
                    {/* Optional Roblox Username Link (no OAuth) */}
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <Gamepad2 className="h-4 w-4 text-indigo-400" />
                            <h4 className="text-sm font-semibold text-white">Roblox Account (Optional)</h4>
                        </div>
                        <p className="text-xs text-zinc-500 mb-3">
                            Set your Roblox username manually (no Roblox login required) to match your in-game{" "}
                            <code className="text-zinc-300">:log</code> commands and mod calls.
                        </p>

                        <form onSubmit={handleSaveRoblox} className="flex gap-2">
                            <input
                                type="text"
                                value={robloxInput}
                                onChange={(e) => setRobloxInput(e.target.value)}
                                placeholder="Roblox username..."
                                disabled={savingRoblox}
                                className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                            />
                            <button
                                type="submit"
                                disabled={savingRoblox || !robloxInput.trim()}
                                className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                            >
                                {savingRoblox ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                Save
                            </button>
                            {linkedUsername && (
                                <button
                                    type="button"
                                    onClick={handleUnlinkRoblox}
                                    disabled={savingRoblox}
                                    className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400 hover:bg-red-500/10 hover:text-red-400 transition-colors"
                                >
                                    Unlink
                                </button>
                            )}
                        </form>
                        {robloxMsg && (
                            <p className={`mt-2 text-xs ${robloxMsg.type === "ok" ? "text-emerald-400" : "text-red-400"}`}>
                                {robloxMsg.text}
                            </p>
                        )}
                    </div>

                    <div className="border-t border-white/5 pt-6">
                        <h4 className="text-sm font-semibold text-white mb-1">BUTMOD Vision Devices</h4>
                        <p className="text-xs text-zinc-500 mb-4">
                            Devices logged into BUTMOD Vision with your account. Up to 10 active devices allowed — revoke
                            one below to free up a slot.
                        </p>

                        <div className="rounded-xl border border-white/5 divide-y divide-white/5 overflow-hidden">
                            {devices.length === 0 && (
                                <div className="p-6 text-center text-sm text-zinc-500">No devices logged in yet.</div>
                            )}
                            {devices.map((device) => (
                                <DeviceRow key={device.id} device={device} />
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

function DeviceRow({ device }: { device: VisionDeviceSummary }) {
    const [isPending, startTransition] = useTransition()
    const [showConfirm, setShowConfirm] = useState(false)

    const handleRevoke = () => {
        setShowConfirm(false)
        startTransition(async () => {
            await revokeDevice(device.id)
        })
    }

    return (
        <div className="flex items-center justify-between gap-4 p-3">
            <div className="flex items-center gap-3 min-w-0">
                <div className="rounded-lg bg-indigo-500/10 p-2 text-indigo-400 shrink-0">
                    <Laptop className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{device.deviceName || "Unnamed device"}</p>
                    <p className="text-xs text-zinc-500">
                        Added {new Date(device.createdAt).toLocaleDateString()}
                        {device.lastUsedAt && ` • Last used ${new Date(device.lastUsedAt).toLocaleDateString()}`}
                    </p>
                </div>
            </div>

            <button
                onClick={() => setShowConfirm(true)}
                disabled={isPending}
                className="rounded-lg p-2 text-zinc-400 hover:bg-red-500/10 hover:text-red-400 transition-colors shrink-0 disabled:opacity-50"
                title="Revoke Device"
            >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            </button>

            <ConfirmModal
                isOpen={showConfirm}
                onClose={() => setShowConfirm(false)}
                onConfirm={handleRevoke}
                title="Revoke Device"
                description={`"${device.deviceName || "this device"}" will be signed out of BUTMOD Vision immediately and will need to log in again to reconnect.`}
                confirmLabel="Revoke Device"
                isLoading={isPending}
            />
        </div>
    )
}
