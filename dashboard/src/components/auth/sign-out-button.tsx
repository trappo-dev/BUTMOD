"use client"

import React from "react"
import { useAuthUser } from "@/components/providers/auth-provider"

export function SignOutButton({
    children,
    redirectUrl = "/",
}: {
    children?: React.ReactNode
    redirectUrl?: string
}) {
    const { signOut } = useAuthUser()

    if (React.isValidElement(children)) {
        return React.cloneElement(children as React.ReactElement<any>, {
            onClick: (e: React.MouseEvent) => {
                ;(children as any).props?.onClick?.(e)
                signOut(redirectUrl)
            },
        })
    }

    return (
        <button type="button" onClick={() => signOut(redirectUrl)}>
            {children || "Sign Out"}
        </button>
    )
}
