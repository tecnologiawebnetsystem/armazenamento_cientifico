// oxlint-disable-next-line import/no-unassigned-import -- impede que a sessão da API chegue ao bundle do navegador
import "server-only"

import { cookies } from "next/headers"

export type DatabricksQueryResult =
  | { ok: true; columns: string[]; rows: unknown[][]; sql: string }
  | {
      ok: false
      error: string
      diagnostic?: {
        httpStatus: number | null
        requestId: string | null
        errorCode: string | null
      }
    }

type DatabricksPayload = {
  ok?: boolean
  columns?: string[]
  rows?: unknown[][]
  sql?: string
  detail?: string
  message?: string
  error?: string
  request_id?: string
}

const SESSION_COOKIE = "wayon_session_id"
const MAX_SQL_LENGTH = 4000
const MAX_RITM_LENGTH = 128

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

async function getSessionCookie() {
  return (await cookies()).get(SESSION_COOKIE)?.value
}

async function parseDatabricksResponse(
  response: Response
): Promise<DatabricksQueryResult> {
  const payload = (await response
    .json()
    .catch(() => null)) as DatabricksPayload | null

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
    !Array.isArray(payload.rows) ||
    typeof payload.sql !== "string"
  ) {
    return {
      ok: false,
      error: "A API retornou uma resposta inválida para a consulta Databricks.",
    }
  }

  return {
    ok: true,
    columns: payload.columns,
    rows: payload.rows,
    sql: payload.sql,
  }
}

function unavailableBackendResult(): DatabricksQueryResult {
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

function validateRitm(ritmInput?: string) {
  const ritm = ritmInput?.trim() ?? ""
  if (ritm.length > MAX_RITM_LENGTH || hasControlCharacters(ritm)) {
    return {
      error: "O RITM deve ter no máximo 128 caracteres imprimíveis.",
    }
  }
  return { ritm }
}

export async function getInitialDatabricksRecords(
  ritmInput?: string
): Promise<DatabricksQueryResult> {
  const validation = validateRitm(ritmInput)
  if (validation.error) return { ok: false, error: validation.error }

  const cookieValue = await getSessionCookie()
  if (!cookieValue) {
    return {
      ok: false,
      error: "Sua sessão expirou. Entre novamente para continuar.",
    }
  }

  const query = new URLSearchParams()
  if (validation.ritm) query.set("ritm", validation.ritm)
  const url = `${getBackendBaseUrl()}/api/databricks/records${query.size ? `?${query}` : ""}`

  try {
    const response = await fetch(url, {
      headers: {
        Cookie: `${SESSION_COOKIE}=${encodeURIComponent(cookieValue)}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(65_000),
    })
    return await parseDatabricksResponse(response)
  } catch (error) {
    // oxlint-disable-next-line no-console -- registra falha de conexão sem dados sensíveis
    console.error("databricks_backend_request_failed", {
      errorType: error instanceof Error ? error.name : "unknown",
    })
    return unavailableBackendResult()
  }
}

export async function runDatabricksQuery(
  sqlInput: string,
  ritmInput = ""
): Promise<DatabricksQueryResult> {
  if (
    typeof sqlInput !== "string" ||
    sqlInput.trim().length === 0 ||
    sqlInput.length > MAX_SQL_LENGTH ||
    hasControlCharacters(sqlInput.replace(/[\n\r\t]/g, ""))
  ) {
    return {
      ok: false,
      error: "Informe um SELECT de até 4.000 caracteres.",
    }
  }

  const validation = validateRitm(ritmInput)
  if (validation.error) return { ok: false, error: validation.error }

  const cookieValue = await getSessionCookie()
  if (!cookieValue) {
    return {
      ok: false,
      error: "Sua sessão expirou. Entre novamente para continuar.",
    }
  }

  try {
    const response = await fetch(
      `${getBackendBaseUrl()}/api/databricks/query`,
      {
        method: "POST",
        headers: {
          Cookie: `${SESSION_COOKIE}=${encodeURIComponent(cookieValue)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sql: sqlInput, ritm: validation.ritm || null }),
        cache: "no-store",
        signal: AbortSignal.timeout(65_000),
      }
    )
    return await parseDatabricksResponse(response)
  } catch (error) {
    // oxlint-disable-next-line no-console -- registra falha de conexão sem dados sensíveis
    console.error("databricks_backend_request_failed", {
      errorType: error instanceof Error ? error.name : "unknown",
    })
    return unavailableBackendResult()
  }
}
