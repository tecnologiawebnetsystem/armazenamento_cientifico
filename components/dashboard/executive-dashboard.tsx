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
    { label: "Área de rede ativos", value: activeProjects, icon: FolderKanbanIcon, href: "/projetos", tone: "green" },
    { label: role === "auditor" ? "Mapas de acesso" : "Membros nas áreas", value: role === "auditor" ? totalMapas : totalMembros, icon: role === "auditor" ? MapIcon : UsersIcon, href: role === "auditor" ? "/pesquisas" : "/projetos", tone: "blue" },
    { label: "Inconsistências", value: inconsistencias, icon: ShieldAlertIcon, href: "/relatorios", tone: "yellow" },
  ]

  return (
    <div className="sw-motion flex flex-col gap-8">
      <header className="relative isolate flex min-h-[250px] flex-col justify-between gap-8 overflow-hidden rounded-3xl bg-petrobras-green p-6 text-primary-foreground shadow-lg sm:min-h-[280px] sm:flex-row sm:items-center sm:p-8 lg:p-10">
        <Image src="/images/dashboard-team-banner.png" alt="" fill priority sizes="(min-width: 1024px) 80vw, 100vw" className="pointer-events-none absolute inset-0 -z-20 object-cover object-center opacity-70" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-petrobras-green via-petrobras-green/90 to-petrobras-blue/35" />
        <div className="relative z-10 flex max-w-2xl flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-petrobras-yellow px-3 py-1.5 text-[10px] font-bold tracking-[0.16em] text-accent-foreground uppercase"><span className="size-1.5 rounded-full bg-petrobras-green" />SIGAC</span>
            <span className="text-xs font-semibold tracking-wide text-primary-foreground/85">{view.focus}</span>
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance text-primary-foreground sm:text-4xl lg:text-[2.75rem]">{view.label}</h1>
            <p className="max-w-xl text-sm leading-6 text-primary-foreground/90 sm:text-base">{view.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link href="/projetos" className="sigac-focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-petrobras-yellow px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-petrobras-yellow/90"><FolderKanbanIcon className="size-4" />Consultar áreas de rede</Link>
            {canCreateProject ? <Link href="/projetos/novo" className="sigac-focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-primary-foreground/35 bg-primary-foreground/10 px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-foreground/20"><PlusIcon className="size-4" />Criar área</Link> : null}
          </div>
        </div>
        <div aria-hidden="true" className="relative z-10 hidden shrink-0 rounded-2xl border border-primary-foreground/20 bg-primary-foreground/10 p-4 backdrop-blur-sm sm:flex sm:flex-col sm:gap-2">
          <span className="text-[10px] font-semibold tracking-[0.16em] text-primary-foreground/75 uppercase">Painel de controle</span>
          <span className="flex items-center gap-2 text-sm font-semibold text-primary-foreground"><span className="size-2 rounded-full bg-petrobras-yellow" />Operação em foco</span>
        </div>
      </header>

      <section aria-label="Indicadores essenciais" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {indicators.map((item) => {
          const tone = item.tone === "yellow"
            ? { background: "bg-petrobras-yellow/20", color: "text-accent-foreground", ring: "ring-petrobras-yellow/45", progress: "bg-petrobras-yellow" }
            : item.tone === "blue"
              ? { background: "bg-petrobras-blue/10", color: "text-petrobras-blue", ring: "ring-petrobras-blue/25", progress: "bg-petrobras-blue/75" }
              : { background: "bg-petrobras-green/10", color: "text-petrobras-green", ring: "ring-petrobras-green/25", progress: "bg-petrobras-green/70" }

          return (
            <Link key={item.label} href={item.href} className="group">
              <Card className="sigac-surface h-full border-0 ring-1 ring-border/70 transition-all duration-300 hover:-translate-y-0.5 hover:ring-petrobras-green/50 hover:shadow-md">
                <CardContent className="flex items-center gap-4 p-5 sm:p-6">
                  <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${tone.background} ${tone.color} ring-1 ring-inset ${tone.ring}`}><item.icon className="size-5" /></span>
                  <span className="min-w-0 flex-1"><strong className="block font-heading text-2xl font-semibold tracking-tight sm:text-[1.7rem]">{item.value}</strong><span className="mt-1 block text-xs text-muted-foreground">{item.label}</span><span className="mt-3 block h-1 w-16 rounded-full bg-muted"><span className={`block h-full w-2/3 rounded-full ${tone.progress}`} /></span></span>
                  <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
                </CardContent>
              </Card>
            </Link>
          )
        })}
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
