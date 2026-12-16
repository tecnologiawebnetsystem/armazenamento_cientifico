import Image from "next/image"
import Link from "next/link"
import { ActivityIcon, ArrowRightIcon, FolderKanbanIcon, MapIcon, PlusIcon, ShieldAlertIcon, UsersIcon } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import type { ActivityLog, Project, Role } from "@/lib/types"

interface Props {
  role: Role
  canCreateProject: boolean
  projects: Project[]
  totalMembros: number
  totalMapas: number
  inconsistencias: number
  activity: ActivityLog[]
  consultedAt: string
}

const profileView: Record<Role, { label: string; description: string; focus: string }> = {
  admin: { label: "Administração da plataforma", description: "Gerencie os módulos e os parâmetros do sistema.", focus: "Administração" },
  analista: { label: "Gestão das áreas de rede", description: "Visão essencial do ambiente e do portfólio sob sua análise.", focus: "Dashboard" },
  responsavel: { label: "Operação dos projetos", description: "Acompanhe os projetos e acessos que precisam da sua atenção.", focus: "Acompanhamento" },
  patrocinador: { label: "Acompanhamento executivo", description: "Consulte o andamento e o alcance dos projetos patrocinados.", focus: "Visão executiva" },
  auditor: { label: "Conformidade e rastreabilidade", description: "Consulte o escopo auditável e os mapas de acesso registrados.", focus: "Conformidade" },
  solicitante: { label: "Acesso ao repositório", description: "Consulte as informações disponíveis para o seu escopo.", focus: "Consulta" },
}

function formatActivityDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value))
}

function activityDetails(item: ActivityLog): Record<string, unknown> {
  try {
    const details: unknown = JSON.parse(item.detalhes)
    return details && typeof details === "object" && !Array.isArray(details)
      ? details as Record<string, unknown>
      : {}
  } catch {
    return {}
  }
}

function activityPageLabel(route: string) {
  const pathname = route.split(/[?#]/, 1)[0]
  const labels: Record<string, string> = {
    "/": "Página inicial",
    "/dashboard": "Painel inicial",
    "/projetos": "Áreas de rede",
    "/relatorios": "Relatórios",
    "/pesquisas": "Mapas de acesso",
    "/logs": "Auditoria",
  }

  if (labels[pathname]) return labels[pathname]
  if (/^\/projetos\/[^/]+$/.test(pathname)) return "Detalhes da área de rede"
  return "Página da plataforma"
}

function activityLabel(item: ActivityLog) {
  const labels: Record<string, string> = {
    login: "Sessão iniciada",
    logout: "Sessão encerrada",
    "criar-projeto": "Área de rede criada",
    "editar-projeto": "Área de rede atualizada",
    "excluir-projeto": "Área de rede removida",
    "consultar-mapa-acessos": "Consultou um mapa de acessos",
    "exportar-logs": "Exportou os registros de auditoria",
  }

  if (item.acao === "visualizar_pagina") {
    const route = typeof activityDetails(item).rota === "string" ? activityDetails(item).rota as string : item.rota ?? ""
    return `Acessou ${route ? activityPageLabel(route) : "a plataforma"}`
  }

  return labels[item.acao] ?? "Atividade registrada"
}

function activityContext(item: ActivityLog) {
  const route = typeof activityDetails(item).rota === "string" ? activityDetails(item).rota as string : item.rota ?? ""
  const context = item.acao === "visualizar_pagina" && route
    ? activityPageLabel(route)
    : item.projetoNome || item.entidade.replaceAll("_", " ")
  return `${context} · ${formatActivityDate(item.criadoEm)}`
}

export function ExecutiveDashboard({ role, canCreateProject, projects, totalMembros, totalMapas, inconsistencias, activity, consultedAt }: Props) {
  const view = profileView[role] ?? profileView.solicitante
  const activeProjects = projects.filter((project) => project.status === "ativo").length
  const attention = projects.filter((project) => project.status === "pausado").length
  const featuredProjects = projects.filter((project) => project.status === "ativo").slice(0, 3)

  const indicators = [
    { label: "Área de rede ativos", value: activeProjects, icon: FolderKanbanIcon, href: "/projetos" },
    { label: role === "auditor" ? "Mapas de acesso" : "Membros nas áreas", value: role === "auditor" ? totalMapas : totalMembros, icon: role === "auditor" ? MapIcon : UsersIcon, href: role === "auditor" ? "/pesquisas" : "/projetos" },
    { label: "Inconsistências", value: inconsistencias, icon: ShieldAlertIcon, href: "/relatorios" },
  ]

  return (
    <div className="sw-motion flex flex-col gap-8">
      <header className="sigac-grid sigac-surface relative isolate flex min-h-[220px] flex-col justify-center overflow-hidden rounded-[1.5rem] border border-border/70 p-6 shadow-sm sm:min-h-[240px] sm:p-7 lg:min-h-[260px] lg:p-8">
        <div aria-hidden="true" className="absolute inset-y-0 right-0 w-2/3">
          <Image src="/images/dashboard-team-banner.png" alt="" fill sizes="(min-width: 1024px) 80vw, 100vw" className="object-cover object-right opacity-85" />
        </div>
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-card via-card/90 to-card/15" />
        <div className="relative z-10 flex max-w-3xl flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-sm border border-primary/20 bg-primary/8 px-2.5 py-1 text-[10px] font-bold tracking-[0.18em] text-primary uppercase"><span className="size-1.5 rounded-full bg-primary" />SIGAC</span>
            <span className="h-4 w-px bg-border" />
            <span className="text-xs font-medium text-muted-foreground">{view.focus}</span>
          </div>
          <div className="space-y-2">
            <h1 className="sigac-page-title font-heading text-2xl font-semibold tracking-[-0.03em] text-balance sm:text-3xl lg:text-[2.15rem]">{view.label}</h1>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{view.description}</p>
          </div>
        </div>
      </header>

      <section aria-label="Ações rápidas" className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/70 p-3">
        <span className="mr-1 text-xs font-semibold text-muted-foreground">Comece por aqui</span>
        <Link href="/projetos" className="sigac-focus-ring inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-primary/5"><FolderKanbanIcon className="size-4 text-primary" />Consultar área de rede</Link>
        {canCreateProject ? <Link href="/projetos/novo" className="sigac-focus-ring inline-flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/8 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/15"><PlusIcon className="size-4" />Criar área de rede</Link> : null}
      </section>

      <section aria-label="Indicadores essenciais" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {indicators.map((item) => (
          <Link key={item.label} href={item.href} className="group">
            <Card className="sigac-surface h-full border-0 ring-1 ring-border/70 transition-all duration-300 hover:-translate-y-0.5 hover:ring-petrobras-green/50 hover:shadow-md">
              <CardContent className="flex items-center gap-4 p-5 sm:p-6">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-petrobras-green/10 text-petrobras-green ring-1 ring-inset ring-petrobras-green/20"><item.icon className="size-5" /></span>
                <span className="min-w-0 flex-1"><strong className="block font-heading text-2xl font-semibold tracking-tight sm:text-[1.7rem]">{item.value}</strong><span className="mt-1 block text-xs text-muted-foreground">{item.label}</span><span className="mt-3 block h-1 w-16 rounded-full bg-petrobras-green/20"><span className="block h-full w-2/3 rounded-full bg-petrobras-green/70" /></span></span>
                <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </section>

      <p className="text-xs text-muted-foreground">Dados consultados em {formatActivityDate(consultedAt)} · Fonte: banco de dados</p>

      <section className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <Card className="sigac-surface border-0 ring-1 ring-border/70">
          <CardContent className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold tracking-[0.16em] text-primary uppercase">Portfólio</p><h2 className="mt-1 font-heading text-lg font-semibold">Áreas de rede em destaque</h2><p className="mt-1 text-sm text-muted-foreground">Acesso rápido ao que está em operação.</p></div><span className="flex size-9 items-center justify-center rounded-lg bg-muted/60 text-primary"><FolderKanbanIcon className="size-4" /></span></div>
            {featuredProjects.length ? <div className="divide-y divide-border/70 rounded-lg border border-border/70">{featuredProjects.map((project) => <Link key={project.id} href={`/projetos/${project.id}`} className="flex items-center justify-between gap-4 px-3.5 py-3 transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-muted/50"><span className="flex min-w-0 items-center gap-2.5 truncate text-sm font-medium"><span className="size-1.5 shrink-0 rounded-full bg-petrobras-green" />{project.nome}</span><Badge variant="outline" className="border-petrobras-green/25 text-petrobras-green">Ativo</Badge></Link>)}</div> : <p className="rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground">Nenhum projeto ativo no seu escopo.</p>}
          </CardContent>
        </Card>
        <Card className="sigac-surface border-0 ring-1 ring-border/70">
          <CardContent className="flex flex-col gap-5 p-5 sm:p-6"><div><p className="text-[10px] font-bold tracking-[0.16em] text-primary uppercase">Prioridades</p><h2 className="mt-1 font-heading text-lg font-semibold">Próxima atenção</h2><p className="mt-1 text-sm text-muted-foreground">Somente o que pode exigir uma ação.</p></div><div className="flex flex-col gap-2.5"><Link href="/relatorios" className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 p-3.5 transition-colors hover:bg-muted/50"><span className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full bg-petrobras-yellow" />Inconsistências identificadas</span><strong className="font-heading text-xl">{inconsistencias}</strong></Link><div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 p-3.5"><span className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full bg-muted-foreground/50" />Áreas de rede pausadas</span><strong className="font-heading text-xl">{attention}</strong></div></div></CardContent>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.85fr_1.5fr]">
        <Card className="sigac-surface border-0 ring-1 ring-border/70">
          <CardContent className="flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4"><div><h2 className="font-heading text-lg font-semibold">Saúde do ambiente</h2><p className="mt-1 text-sm text-muted-foreground">Sinais que ajudam a priorizar a operação.</p></div><ShieldAlertIcon className="size-5 text-primary" /></div>
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex items-center justify-between rounded-lg bg-muted/40 p-3"><span>Área de rede ativos</span><strong>{activeProjects} de {projects.length}</strong></div>
              <div className="flex items-center justify-between rounded-lg bg-muted/40 p-3"><span>Inconsistências</span><strong className={inconsistencias > 0 ? "text-amber-700" : "text-emerald-700"}>{inconsistencias}</strong></div>
              <div className="flex items-center justify-between rounded-lg bg-muted/40 p-3"><span>Áreas de rede pausadas</span><strong className={attention > 0 ? "text-red-700" : "text-emerald-700"}>{attention}</strong></div>
            </div>
          </CardContent>
        </Card>
        <Card className="sigac-surface border-0 ring-1 ring-border/70">
          <CardContent className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold tracking-[0.16em] text-primary uppercase">Rastreabilidade</p><h2 className="mt-1 font-heading text-lg font-semibold">Atividade recente</h2><p className="mt-1 text-sm text-muted-foreground">Últimos eventos registrados na plataforma.</p></div><span className="flex size-9 items-center justify-center rounded-lg bg-muted/60 text-primary"><ActivityIcon className="size-4" /></span></div>
            {activity.length ? <div className="relative flex flex-col gap-0 pl-5 before:absolute before:bottom-4 before:left-[5px] before:top-4 before:w-px before:bg-petrobras-green/20">{activity.slice(0, 5).map((item) => <div key={item.id} className="relative flex items-start justify-between gap-4 border-b border-border/60 py-4 first:pt-1 last:border-b-0 last:pb-1"><span className="absolute -left-[1.28rem] top-5 flex size-3 items-center justify-center rounded-full border-2 border-card bg-petrobras-green shadow-[0_0_0_3px] shadow-petrobras-green/10" /><div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{activityLabel(item)}</p><p className="mt-1 truncate text-xs text-muted-foreground">{activityContext(item)}</p></div><Badge variant={item.resultado === "erro" ? "destructive" : "outline"} className="shrink-0 rounded-full border-petrobras-green/25 px-3 text-petrobras-green">{item.resultado === "erro" ? "Falhou" : "Concluído"}</Badge></div>)}</div> : <p className="rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground">Ainda não há atividade registrada.</p>}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
