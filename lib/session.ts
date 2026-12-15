import { cookies } from "next/headers"
import type { SessionUser } from "@/lib/types"

/**
 * Compatibilidade para páginas server-side. A sessão de autenticação oficial
 * é mantida pelo cookie httpOnly emitido pelo backend FastAPI.
 */
const SESSION_COOKIE = "wayon_session_id"

export async function getSessionUserId(): Promise<string | null> {
  const store = await cookies()
  return store.get(SESSION_COOKIE)?.value ?? null
}

export type BackendSessionResult = {
  user: SessionUser | null
  accessDeniedReason?: "solicitante"
}

export async function getBackendSessionResult(): Promise<BackendSessionResult> {
  const store = await cookies()
  const sessionId = store.get(SESSION_COOKIE)?.value
  if (!sessionId) return { user: null }

  const baseUrl = process.env.NODE_ENV === "production"
    ? (process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "")
    : "http://localhost:8080"
  try {
    const response = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Cookie: `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}` },
      cache: "no-store",
    })
    if (!response.ok) {
      if (response.status === 403) {
        const payload = (await response.json().catch(() => null)) as { detail?: unknown } | null
        if (typeof payload?.detail === "string" && /solicitante/i.test(payload.detail)) {
          return { user: null, accessDeniedReason: "solicitante" }
        }
      }
      return { user: null }
    }
    const payload = (await response.json()) as { user: SessionUser | null }
    return { user: payload.user }
  } catch {
    // Se o backend estiver indisponível, trate a sessão como ausente e permita novo login.
    return { user: null }
  }
}

export async function getBackendSession(): Promise<SessionUser | null> {
  return (await getBackendSessionResult()).user
}

export async function setSessionUserId(userId: string) {
  const store = await cookies()
  store.set(SESSION_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  })
}

export async function clearSession() {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}
