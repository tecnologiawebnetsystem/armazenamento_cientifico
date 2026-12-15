import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { DatabricksPreview } from "@/components/databricks-preview"
import { getInitialDatabricksRecords } from "@/lib/databricks"
import { getBackendSessionResult } from "@/lib/session"

export const metadata: Metadata = {
  title: "SIGAC-AIDA | Explorador de chamados",
  description:
    "Explore chamados autorizados no SIGAC-AIDA com consultas SQL somente leitura.",
}

export const runtime = "nodejs"

export default async function SigacAidaPage({
  searchParams,
}: {
  searchParams: Promise<{ ritm?: string | string[] }>
}) {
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

  const params = await searchParams
  const ritmParam = params.ritm
  const ritm = typeof ritmParam === "string" ? ritmParam : ""
  const result = Array.isArray(ritmParam)
    ? {
        ok: false as const,
        error: "Informe apenas um valor para o campo RITM.",
      }
    : await getInitialDatabricksRecords(ritm)

  return <DatabricksPreview result={result} ritm={ritm.slice(0, 128)} />
}
