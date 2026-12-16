"use client"

import useSWR from "swr"
import { ExecutiveDashboard } from "@/components/dashboard/executive-dashboard"
import { PageError, PageLoading } from "@/components/ui/page-state"
import { useSession } from "@/hooks/use-session"
import { normalizeRole } from "@/hooks/use-permissions"
import { PageHeader, PageLayout } from "@/components/shared/page-layout"
import { getDashboardSummary, getInconsistencyReport } from "@/lib/api-client"
import type { DashboardSummary, Role } from "@/lib/types"

const fetcher = () => getDashboardSummary()

export function DashboardPageContent() {
  const { user } = useSession()
  const { data, error, isLoading } = useSWR<DashboardSummary>(user ? "dashboard-summary" : null, fetcher, { revalidateOnFocus: false })
  const { data: inconsistencyData } = useSWR(user ? "dashboard-inconsistencies" : null, () => getInconsistencyReport(), { revalidateOnFocus: false })

  if (!user) {
    return <PageLayout><PageHeader eyebrow="Dashboard" title="Dashboard" description="Visão executiva das áreas de rede e acessos autorizados." imageSide="right" /><PageLoading label="Validando sessão..." /></PageLayout>
  }

  if (isLoading) {
    return <PageLayout><PageHeader eyebrow="Dashboard" title="Dashboard" description="Visão executiva das áreas de rede e acessos autorizados." imageSide="right" /><PageLoading label="Consultando indicadores no banco de dados..." /></PageLayout>
  }

  if (error || !data) {
    return <PageLayout><PageHeader eyebrow="Dashboard" title="Dashboard" description="Visão executiva das áreas de rede e acessos autorizados." imageSide="right" /><PageError title="Não foi possível consultar o dashboard" message="Verifique a sessão e a disponibilidade da API." /></PageLayout>
  }

  return <ExecutiveDashboard role={normalizeRole(user?.role) as Role} canCreateProject={Boolean(user?.permissions?.includes("projeto.criar"))} projects={data.projects} totalMembros={data.totalMembros} totalMapas={data.totalMapas} inconsistencias={inconsistencyData?.total ?? 0} activity={data.activity} consultedAt={data.consultedAt} />
}
