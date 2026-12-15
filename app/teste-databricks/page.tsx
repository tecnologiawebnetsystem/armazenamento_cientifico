import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { DatabricksPreview } from "@/components/databricks-preview"
import { getFirstTenDatabricksRecords } from "@/lib/databricks"
import { getBackendSessionResult } from "@/lib/session"

export const metadata: Metadata = {
  title: "Teste de acesso Databricks | SIGAC",
  description:
    "Consulta de validação dos primeiros registros da tabela de chamados.",
}

export const runtime = "nodejs"

export default async function DatabricksTestPage() {
  const { user, accessDeniedReason } = await getBackendSessionResult()
  if (!user) {
    redirect(
      accessDeniedReason === "solicitante"
        ? "/login?auth_error=solicitante"
        : "/login"
    )
  }

  if (user.role !== "admin" && user.role !== "analista") {
    redirect("/forbidden")
  }

  const result = await getFirstTenDatabricksRecords()

  return <DatabricksPreview result={result} />
}
