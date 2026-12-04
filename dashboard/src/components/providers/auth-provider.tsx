"use client"

import React, { createContext, useCallback, useContext, useEffect, useState } from "react"

export interface ClientUser {
    id: string
    username: string | null
    name: string | null
    image: string | null
    discordId?: string
    robloxId?: string
    robloxUsername?: string
    isSuperAdmin?: boolean
}

interface AuthContextValue {
    user: ClientUser | null
    isLoaded: boolean
    isSignedIn: boolean
    refreshUser: () => Promise<void>
    signOut: (redirectTo?: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
    user: null,
    isLoaded: false,
    isSignedIn: false,
    refreshUser: async () => {},
    signOut: async () => {},
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<ClientUser | null>(null)
    const [isLoaded, setIsLoaded] = useState(false)

    const refreshUser = useCallback(async () => {
        try {
            const res = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" })
            if (res.ok) {
                const data = await res.json()
                setUser(data.user || null)
            } else {
                setUser(null)
            }
        } catch {
            setUser(null)
        } finally {
            setIsLoaded(true)
        }
    }, [])

    useEffect(() => {
        refreshUser()
    }, [refreshUser])

    const signOut = useCallback(async (redirectTo = "/") => {
        try {
            await fetch("/api/auth/logout", { method: "POST", credentials: "include" })
        } finally {
            setUser(null)
            window.location.href = redirectTo
        }
    }, [])

    return (
        <AuthContext.Provider
            value={{
                user,
                isLoaded,
                isSignedIn: !!user,
                refreshUser,
                signOut,
            }}
        >
            {children}
        </AuthContext.Provider>
    )
}

export function useAuthUser() {
    return useContext(AuthContext)
}

export function useUser() {
    const { user, isLoaded, isSignedIn } = useContext(AuthContext)
    return { user, isLoaded, isSignedIn }
}
