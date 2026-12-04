import { NextRequest, NextResponse } from "next/server"
import { jwtVerify } from "jose"

const SESSION_COOKIE_NAME = "butmod_session"
const SUPER_ADMIN_ID = process.env.SUPER_ADMIN_ID || ""

const FRESH_TTL_MS = 5_000
const STALE_LIMIT_MS = 60_000

type CacheEntry = { maintenance: boolean; fetchedAt: number }
let maintenanceCache: CacheEntry | null = null
let inflight: Promise<CacheEntry | null> | null = null

function isDashboardRoute(pathname: string): boolean {
    return pathname.startsWith("/dashboard") || pathname.startsWith("/api/")
}

function isSuperAdminRoute(pathname: string): boolean {
    return pathname.startsWith("/admin/super") || pathname.startsWith("/api/admin/super")
}

function isPublicApi(pathname: string): boolean {
    return (
        pathname === "/api/maintenance-check" ||
        pathname.startsWith("/api/vision/") ||
        pathname.startsWith("/api/auth/")
    )
}

async function getEdgeSecretBytes(): Promise<Uint8Array | null> {
    const secret =
        process.env.AUTH_SECRET ||
        process.env.NEXTAUTH_SECRET ||
        process.env.INTERNAL_SYNC_SECRET
    if (!secret) return null
    const encoded = new TextEncoder().encode(secret)
    const digest = await crypto.subtle.digest("SHA-256", encoded)
    return new Uint8Array(digest)
}

async function getSessionIdentityFromRequest(req: NextRequest): Promise<{ userId?: string; discordId?: string } | null> {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value
    if (!token) return null
    const secretBytes = await getEdgeSecretBytes()
    if (!secretBytes) return null
    try {
        const { payload } = await jwtVerify(token, secretBytes, {
            issuer: "butmod-auth",
            audience: "butmod-dashboard",
        })
        return {
            userId: typeof payload.userId === "string" ? payload.userId : undefined,
            discordId: typeof payload.discordId === "string" ? payload.discordId : undefined,
        }
    } catch {
        return null
    }
}

async function fetchMaintenanceState(origin: string): Promise<CacheEntry | null> {
    if (inflight) return inflight
    inflight = (async () => {
        const attempt = async (url: string) =>
            fetch(url, { cache: "no-store", signal: AbortSignal.timeout(2000) })

        try {
            let res: Response
            try {
                res = await attempt(`${origin}/api/maintenance-check`)
            } catch {
                res = await attempt(`http://localhost:${process.env.PORT || 41729}/api/maintenance-check`)
            }
            if (!res.ok) return null
            const data = await res.json()
            const entry: CacheEntry = {
                maintenance: !!data.maintenance,
                fetchedAt: Date.now(),
            }
            maintenanceCache = entry
            return entry
        } catch (e) {
            console.error("[middleware] maintenance check failed:", e)
            return null
        } finally {
            inflight = null
        }
    })()
    return inflight
}

async function getMaintenanceState(origin: string): Promise<{ maintenance: boolean; degraded: boolean }> {
    const now = Date.now()

    if (maintenanceCache && now - maintenanceCache.fetchedAt < FRESH_TTL_MS) {
        return { maintenance: maintenanceCache.maintenance, degraded: false }
    }

    const fresh = await fetchMaintenanceState(origin)
    if (fresh) return { maintenance: fresh.maintenance, degraded: false }

    if (maintenanceCache && now - maintenanceCache.fetchedAt < STALE_LIMIT_MS) {
        return { maintenance: maintenanceCache.maintenance, degraded: true }
    }

    return { maintenance: true, degraded: true }
}

export async function middleware(req: NextRequest) {
    const pathname = req.nextUrl.pathname

    if (!isDashboardRoute(pathname) || isPublicApi(pathname)) {
        return NextResponse.next()
    }

    const { maintenance } = await getMaintenanceState(req.nextUrl.origin)

    if (!maintenance) {
        return NextResponse.next()
    }

    const identity = await getSessionIdentityFromRequest(req)
    const isSuper =
        !!SUPER_ADMIN_ID &&
        !!identity &&
        (identity.userId === SUPER_ADMIN_ID || identity.discordId === SUPER_ADMIN_ID)

    if (isSuper || isSuperAdminRoute(pathname)) {
        return NextResponse.next()
    }

    if (pathname.startsWith("/api")) {
        return new NextResponse(JSON.stringify({ error: "Service Unavailable: Maintenance Mode" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
        })
    }

    return NextResponse.next()
}

export const config = {
    matcher: [
        "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        "/(api|trpc)(.*)",
    ],
}
