// oxlint-disable-next-line import/no-unassigned-import -- impede que a sessão da API chegue ao bundle do navegador
import "server-only"

import { cookies } from "next/headers"

export type DatabricksQueryResult =
  | { ok: true; columns: string[]; rows: unknown[][] }
  | {
      ok: false
      error: string
      diagnostic?: {
        httpStatus: number | null
        requestId: string | null
        errorCode: string | null
      }
    }

const SESSION_COOKIE = "wayon_session_id"

function hasControlCharacters(value: string) {
  return [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f)
  })
}

function getBackendBaseUrl() {
  if (process.env.NODE_ENV !== "production") return "http://localhost:8080"
  return (
    process.env.BACKEND_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    ""
  ).replace(/\/$/, "")
}

export async function getFirstTenDatabricksRecords(
  ritmInput?: string
): Promise<DatabricksQueryResult> {
  const ritm = ritmInput?.trim() ?? ""
  if (ritm.length > 128 || hasControlCharacters(ritm)) {
    return {
      ok: false,
      error: "O RITM deve ter no máximo 128 caracteres imprimíveis.",
    }
  }

  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value
  if (!cookieValue) {
    return {
      ok: false,
      error: "Sua sessão expirou. Entre novamente para continuar.",
    }
  }

  const query = new URLSearchParams()
  if (ritm) query.set("ritm", ritm)
  const url = `${getBackendBaseUrl()}/api/databricks/records${query.size ? `?${query}` : ""}`

  try {
    const response = await fetch(url, {
      headers: {
        Cookie: `${SESSION_COOKIE}=${encodeURIComponent(cookieValue)}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(65_000),
    })
    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean
      columns?: string[]
      rows?: unknown[][]
      detail?: string
      message?: string
      error?: string
      request_id?: string
    } | null

    if (!response.ok) {
      return {
        ok: false,
        error:
          payload?.detail ??
          payload?.message ??
          `Não foi possível consultar o Databricks (HTTP ${response.status}).`,
        diagnostic: {
          httpStatus: response.status,
          requestId:
            response.headers.get("x-request-id") ?? payload?.request_id ?? null,
          errorCode:
            response.headers.get("x-diagnostic-code") ?? payload?.error ?? null,
        },
      }
    }

    if (
      !payload ||
      payload.ok !== true ||
      !Array.isArray(payload.columns) ||
      !Array.isArray(payload.rows)
    ) {
      return {
        ok: false,
        error:
          "A API retornou uma resposta inválida para a consulta Databricks.",
      }
    }

    return { ok: true, columns: payload.columns, rows: payload.rows }
  } catch (error) {
    // oxlint-disable-next-line no-console -- registra falha de conexão sem dados sensíveis
    console.error("databricks_backend_request_failed", {
      errorType: error instanceof Error ? error.name : "unknown",
    })
    return {
      ok: false,
      error:
        "Não foi possível acessar a API do backend. Verifique se ela está disponível.",
      diagnostic: {
        httpStatus: null,
        requestId: null,
        errorCode: "BACKEND_UNREACHABLE",
      },
    }
  }
}
