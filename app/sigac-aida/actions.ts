"use server"

import {
  runDatabricksQuery,
  type DatabricksQueryResult,
} from "@/lib/databricks"
import { getBackendSessionResult } from "@/lib/session"

export async function executeDatabricksQuery(input: {
  sql: string
  ritm: string
}): Promise<DatabricksQueryResult> {
  if (
    !input ||
    typeof input.sql !== "string" ||
    typeof input.ritm !== "string" ||
    input.sql.length > 4000 ||
    input.ritm.length > 128
  ) {
    return { ok: false, error: "Os parâmetros da consulta são inválidos." }
  }

  const { user } = await getBackendSessionResult()
  if (!user) {
    return {
      ok: false,
      error: "Sua sessão expirou. Entre novamente para continuar.",
    }
  }
  if (user.role !== "admin" && user.role !== "analista") {
    return {
      ok: false,
      error: "Seu perfil não tem acesso ao explorador de dados.",
    }
  }

  return runDatabricksQuery(input.sql, input.ritm)
}
