"use client"

import { useEffect, useMemo, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ExportButton, ExportFieldsDialog, type ExportField, type ExportFormat } from "@/components/export-fields-dialog"
import useSWR from "swr"
import { ActivityIcon, ChevronLeftIcon, ChevronRightIcon, EyeIcon, FilterIcon, RefreshCwIcon, SearchIcon, ShieldCheckIcon, UserRoundIcon, XIcon, type LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { PetrobrasLoading } from "@/components/petrobras-loading"
import { PageHeader, PageLayout } from "@/components/shared/page-layout"
import { ApiError, getActivityLogs, getProjects, recordAuditEvent, verifyActivityLogIntegrity, type ActivityLogIntegrity } from "@/lib/api-client"
import type { ActivityLog } from "@/lib/types"

type LogWithUser = ActivityLog & { userName?: string | null; userEmail?: string | null }

const actionLabels: Record<string, string> = {
  login: "Entrada na plataforma",
  logout: "Saída da plataforma",
  "consultar-mapa-acessos": "Consulta ao mapa de acessos",
  "consultar-area-rede": "Consulta à área de rede",
  "consultar-grupos-projeto": "Consulta aos grupos da área de rede",
  "consultar-membros-projeto": "Consulta aos membros da área de rede",
  "consultar-acessos-pasta": "Consulta aos acessos da pasta",
  "exportar-relatorio": "Exportação de relatório",
  "exportar-logs": "Exportação de logs",
  servicenow_pagina_acessada: "Acesso à página ServiceNow",
  servicenow_historico_exportado: "Exportou relatório do ServiceNow",
  servicenow_ritm_selected: "Seleção de RITM no ServiceNow",
  servicenow_ritm_query: "Consulta de RITM no ServiceNow",
  visualizar_pagina: "Acesso à página",
  enviar_formulario: "Envio de formulário",
  erro_frontend: "Aviso de erro da interface",
  download: "Download iniciado pela interface",
  "criar-projeto": "Criação de área de rede",
  "editar-projeto": "Edição de área de rede",
  "excluir-projeto": "Exclusão de projeto",
  "adicionar-membro": "Adição de membro",
  "atualizar-membro": "Atualização de membro",
  "remover-membro": "Remoção de membro",
  "criar-solicitacao-acesso": "Solicitação de acesso",
  "aprovar-solicitacao": "Aprovação de solicitação",
  "negar-solicitacao": "Negação de solicitação",
  "atualizar-papel-usuario": "Atualização de papel de usuário",
  "atualizar-matriz-permissoes": "Atualização da matriz de permissões",
  "atualizar-parametros": "Atualização de parâmetros",
  "atualizar-area-rede": "Atualização de área de rede",
  "login-falha": "Falha de login",
  "sessao-expirada": "Sessão expirada",
  "alterar-senha": "Alteração de senha",
  "ativar-projeto": "Ativação de área de rede",
  "pausar-projeto": "Pausa de área de rede",
  "alterar-responsaveis": "Alteração de responsáveis",
  "sincronizacao-inicio": "Início da sincronização",
  "sincronizacao-sucesso": "Sincronização concluída",
  "sincronizacao-falha": "Falha na sincronização",
  "ler-pasta": "Leitura de pasta",
  "upload-arquivo": "Upload de arquivo",
  "download-arquivo": "Download de arquivo",
  "excluir-arquivo": "Exclusão de arquivo",
  "alterar-tamanho-pasta": "Alteração de tamanho de pasta",
  "conceder-acesso": "Concessão de acesso",
  "remover-acesso": "Remoção de acesso",
  "alterar-permissoes": "Alteração de permissões",
  "criar-grupo": "Criação de grupo",
  "alterar-membros-grupo": "Alteração de membros do grupo",
  "alterar-permissoes-grupo": "Alteração de permissões do grupo",
  "gerar-relatorio": "Geração de relatório",
  "download-relatorio": "Download de relatório",
  "alterar-configuracoes": "Alteração de configurações",
  "acesso-negado": "Acesso negado",
  "tentativa-invalida": "Tentativa inválida",
  "acao-administrativa": "Ação administrativa",
  "erro-rede": "Erro de rede",
  timeout: "Timeout",
  "pasta-indisponivel": "Pasta indisponível",
  "erro-banco": "Erro de banco",
  "erro-integracao": "Erro de integração",
  alterar_status: "Alteração de status",
  exportacao: "Exportação de dados",
}

const routeLabels: Record<string, string> = {
  "/dashboard": "Painel principal",
  "/projetos": "Áreas de rede",
  "/pesquisas": "Mapa de acessos",
  "/logs": "Logs e auditoria",
  "/relatorios": "Relatórios",
}

const entityLabels: Record<string, string> = {
  mapa_acessos: "Mapa de acessos",
  relatorio: "Relatório",
  relatorio_projetos: "Relatório de áreas de rede",
  requisicao: "Requisição",
  interface: "Evento da interface",
  logs_auditoria: "Logs de auditoria",
  servicenow: "ServiceNow",
  servicenow_historico: "Histórico do ServiceNow",
  servicenow_ritm: "RITM do ServiceNow",
  projeto: "Área de Rede",
  projetos: "Área de Redes",
  usuario: "Usuário",
  session: "Sessão de acesso",
  solicitacao_acesso: "Solicitação de acesso",
}

function displayAction(action: string) {
  return actionLabels[action] ?? action.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function parseAuditDetails(log: LogWithUser): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(log.detalhes || "{}")
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function auditOrigin(log: LogWithUser) {
  const source = parseAuditDetails(log).origem_evento
  if (source === "servidor") return "Servidor"
  if (source === "interface") return "Interface · informativo"
  return "Registro legado"
}

function hasIntegrityHash(log: LogWithUser) {
  const integrity = parseAuditDetails(log)["_integridade"]
  return Boolean(integrity && typeof integrity === "object" && "hash_evento" in integrity)
}

function friendlyLogSummary(log: LogWithUser) {
  if (log.acao === "acesso-negado") return "A solicitação foi recusada pelas regras de acesso."
  if (log.acao === "login-falha") return "Não foi possível concluir a autenticação."
  if (log.resultado === "informativo") return "Evento de navegação informado pelo navegador; não representa prova da operação."
  if (log.resultado === "erro") return "A operação não foi concluída. Consulte os detalhes técnicos e o ID de correlação."
  if (log.acao === "cav4_authorization") return "Sessão autenticada e autorização corporativa registrada."
  return "Operação concluída com sucesso, registrada pela aplicação."
}

function displayEntity(entity: string) {
  return entityLabels[entity] ?? entity.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function isTechnicalAuditIdentifier(value: string) {
  const normalized = value.trim()
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)
    || /^[0-9a-f]{32,}$/i.test(normalized)
}

function firstReadableAuditValue(values: unknown[]) {
  return values.find((value): value is string =>
    typeof value === "string"
    && value.trim().length > 0
    && value.trim() !== "-"
    && value.trim() !== "—"
    && !isTechnicalAuditIdentifier(value),
  )?.trim()
}

function displayEntityId(log: LogWithUser, projectNames: Map<string, string> = new Map()) {
  const details = parseAuditDetails(log)
  if (log.acao === "login") return "Acesso autenticado"
  if (log.acao === "logout") return "Sessão encerrada"
  if (log.acao === "cav4_authorization") return "Autorização CAV4 concluída"

  if ((log.acao as string) === "visualizar_pagina") {
    const route = typeof details.rota === "string" ? details.rota : ""
    const routeProjectId = route.match(/^\/projetos\/([^/]+)$/)?.[1]
    return firstReadableAuditValue([details.projeto_nome, details.projeto])
      || (routeProjectId ? projectNames.get(routeProjectId) : undefined)
      || (routeProjectId ? "Área de rede relacionada" : routeLabels[route] || route)
      || "Página consultada"
  }

  const projectId = log.projetoId || log.entidadeId
  const projectName = log.projetoNome || projectNames.get(projectId) || projectNames.get(log.entidadeId)
  const detailValue = firstReadableAuditValue([
    details.projeto_nome,
    details.projeto,
    details.codigo,
    details.nome,
    details.relatorio,
    details.identificador_interface,
  ])

  if (log.acao === "atualizar-area-rede" || log.acao === "alterar_status") {
    return detailValue || projectName || "Área de rede atualizada"
  }
  if (log.acao === "consultar" && log.entidade === "relatorio_projetos") {
    return "Relatório de áreas de rede"
  }
  if (log.acao === "consultar-mapa-acessos" || log.acao === "exportar-relatorio") {
    return detailValue || projectName || displayEntity(log.entidade)
  }

  if (projectName) return projectName
  if (detailValue) return detailValue

  const technicalId = log.entidadeId?.trim()
  if (technicalId && technicalId !== "-" && technicalId !== "—") {
    if (!isTechnicalAuditIdentifier(technicalId)) return technicalId
    return log.entidade === "projeto" ? "Área de rede relacionada" : `${displayEntity(log.entidade)} relacionada`
  }

  if (log.acao === "consultar") return `${displayEntity(log.entidade)} consultada`
  return displayEntity(log.entidade)
}

const exportFields: ExportField[] = [
  { key: "evento", label: "Evento / entidade" },
  { key: "usuario", label: "Usuário" },
  { key: "identificador", label: "Identificador" },
  { key: "resultado", label: "Resultado" },
  { key: "criadoEm", label: "Data e hora" },
]

function formatLogDetails(details: string) {
  if (!details) return "Nenhum detalhe técnico foi registrado."
  try {
    return JSON.stringify(JSON.parse(details), null, 2)
  } catch {
    return details
  }
}

function escapeCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}

function getExportValue(log: LogWithUser, key: string, projectNames: Map<string, string>) {
  const values: Record<string, string> = {
    evento: `${displayAction(log.acao)} · ${displayEntity(log.entidade)}`,
    usuario: log.userName ?? log.userId ?? "Usuário não identificado",
    acao: displayAction(log.acao),
    entidade: displayEntity(log.entidade),
    criadoEm: new Date(log.criadoEm).toLocaleString("pt-BR"),
    identificador: displayEntityId(log, projectNames),
    resultado: log.resultado ?? "sucesso",
    detalhes: log.detalhes ?? "",
  }
  return values[key] ?? ""
}

async function downloadLogExport(logs: LogWithUser[], fields: string[], format: ExportFormat, projectNames: Map<string, string>) {
  const headers = fields.map((key) => exportFields.find((field) => field.key === key)?.label ?? key)
  const rows = logs.map((log) => fields.map((key) => getExportValue(log, key, projectNames)))
  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n")
  const text = [headers.join(" | "), ...rows.map((row) => row.join(" | "))].join("\n")
  if (format === "pdf") {
    const printWindow = window.open("", "_blank", "width=900,height=700")
    if (printWindow) {
      printWindow.document.write(`<html lang="pt-BR"><head><title>Logs de auditoria</title><style>body{font-family:Arial,sans-serif;padding:24px}h1{font-size:20px}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #ccc;padding:6px;text-align:left;vertical-align:top}th{background:#eee}</style></head><body><h1>Logs de auditoria</h1><table><thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${value.replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`)
      printWindow.document.close(); printWindow.focus(); printWindow.print(); printWindow.close()
    }
  } else {
    const blob = new Blob([format === "csv" ? `\ufeff${csv}` : text], { type: format === "csv" ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8" })
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `auditoria-sigac-${new Date().toISOString().slice(0, 10)}.${format}`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
  }
  await recordAuditEvent({ action: "exportacao", entity: "logs_auditoria", details: { formato: format, quantidade: logs.length, campos: fields } }).catch(() => undefined)
}

export default function LogsPage() {
  const [query, setQuery] = useState("")
  const [debouncedQuery, setDebouncedQuery] = useState("")
  const [action, setAction] = useState("todos")
  const [entity, setEntity] = useState("todos")
  const [result, setResult] = useState("todos")
  const [source, setSource] = useState("todos")
  const [projectName, setProjectName] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [page, setPage] = useState(1)
  const [exportOpen, setExportOpen] = useState(false)
  const [integrityReport, setIntegrityReport] = useState<ActivityLogIntegrity | null>(null)
  const [integrityLoading, setIntegrityLoading] = useState(false)
  const [integrityError, setIntegrityError] = useState<string | null>(null)

  async function runIntegrityCheck() {
    setIntegrityLoading(true)
    setIntegrityError(null)
    try {
      setIntegrityReport(await verifyActivityLogIntegrity(1000))
    } catch (error) {
      setIntegrityError(error instanceof Error ? error.message : "Não foi possível verificar a integridade.")
    } finally {
      setIntegrityLoading(false)
    }
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedQuery(query), 350)
    return () => window.clearTimeout(timeoutId)
  }, [query])

  const { data, error, isLoading, isValidating, mutate } = useSWR(
    ["/api/activity-logs", page, debouncedQuery, action, entity, result, source, projectName, dateFrom, dateTo],
    () => getActivityLogs({ page, limit: 25, q: debouncedQuery, action: action === "todos" ? undefined : action, entity: entity === "todos" ? undefined : entity, result: result === "todos" ? undefined : result, source: source === "todos" ? undefined : source, project_name: projectName, date_from: dateFrom, date_to: dateTo }),
    { keepPreviousData: true },
  )
  const { data: projectsData } = useSWR("/api/projects/log-names", () => getProjects({ limit: 1000 }))
  const projectNames = useMemo(() => new Map((projectsData?.projects ?? []).map((project) => [project.id, project.nome])), [projectsData?.projects])
  const [selectedLog, setSelectedLog] = useState<LogWithUser | null>(null)
  const allLogs = useMemo(() => (data?.logs ?? []) as LogWithUser[], [data?.logs])
  const pagination = data?.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 }
  const actions = useMemo(() => Array.from(new Set(allLogs.map((log) => log.acao))), [allLogs])
  const entities = useMemo(() => Array.from(new Set(allLogs.map((log) => log.entidade))), [allLogs])
  const logs = allLogs

  const users = new Set(allLogs.map((log) => log.userId)).size
  const errors = allLogs.filter((log) => log.resultado === "erro").length
  const metricCards: Array<[string, number, LucideIcon, string, string]> = [
    ["Eventos nesta página", allLogs.length, ActivityIcon, "border-t-petrobras-green bg-petrobras-green/5 text-petrobras-green", "border-petrobras-green/15 bg-petrobras-green/10 text-petrobras-green"],
    ["Usuários observados", users, UserRoundIcon, "border-t-petrobras-yellow bg-petrobras-yellow/10 text-petrobras-blue", "border-petrobras-yellow/25 bg-petrobras-yellow/20 text-petrobras-blue"],
    ["Ações distintas", actions.length, ShieldCheckIcon, "border-t-petrobras-blue bg-petrobras-blue/5 text-petrobras-blue", "border-petrobras-blue/15 bg-petrobras-blue/10 text-petrobras-blue"],
    ["Falhas nesta página", errors, errors ? XIcon : ShieldCheckIcon, errors ? "border-t-destructive bg-destructive/5 text-destructive" : "border-t-petrobras-teal bg-petrobras-teal/5 text-petrobras-teal", errors ? "border-destructive/15 bg-destructive/10 text-destructive" : "border-petrobras-teal/15 bg-petrobras-teal/10 text-petrobras-teal"],
  ]

  if (isLoading && !data) return <main className="flex flex-col gap-6"><PageHeader eyebrow="Governança de acesso · rastreabilidade" title="Logs de auditoria" imageSide="right" imageSrc="/images/reports-team-banner.png" /><PetrobrasLoading label="Carregando trilha de auditoria..." /></main>
  if (error || !data) return <main className="flex flex-col gap-6"><PageHeader eyebrow="Governança de acesso · rastreabilidade" title="Logs de auditoria" imageSide="right" imageSrc="/images/reports-team-banner.png" /><section className="grid gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-5" role="alert"><p className="font-semibold text-destructive">Não foi possível carregar os logs.</p><p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : "Ocorreu um erro inesperado ao consultar a API."}</p>{error instanceof ApiError && <dl className="grid gap-2 border-t border-destructive/15 pt-3 text-xs sm:grid-cols-2"><div><dt className="font-semibold text-muted-foreground">Requisição</dt><dd className="mt-1 break-all font-mono">{error.method} {error.path} · HTTP {error.status}</dd></div><div><dt className="font-semibold text-muted-foreground">ID de correlação</dt><dd className="mt-1 break-all font-mono">{error.requestId ?? "Não recebido pela API"}</dd></div></dl>}</section></main>

  return <PageLayout>
    <PageHeader
      eyebrow="Governança de acesso · rastreabilidade"
      title="Logs de auditoria"
      description="Consulte ações registradas pelo servidor e eventos informativos da interface, com contexto, resultado e detalhes de integridade."
      imageSide="right" imageSrc="/images/reports-team-banner.png"
    />
    <section aria-label="Indicadores da auditoria" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {metricCards.map(([label, value, Icon, cardTone, iconTone]) => <Card key={label} className={`gap-3 rounded-xl border border-border/70 border-t-4 ${cardTone} py-4 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md`}><CardContent className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 font-mono text-3xl font-bold tabular-nums text-foreground">{value}</p></div><div className={`rounded-xl border p-3 ${iconTone}`}><Icon className="size-5" /></div></CardContent></Card>)}
    </section>

    <section aria-label="Verificação de integridade da auditoria" className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">Integridade dos registros</p>
        <p className="mt-1 text-sm text-muted-foreground">Recalcula os hashes dos últimos 1.000 eventos encadeados. Eventos anteriores à ativação aparecem como legados.</p>
        {integrityReport && <p className={`mt-2 text-sm ${integrityReport.status === "divergente" ? "text-destructive" : "text-muted-foreground"}`} role="status">
          {integrityReport.status === "valido"
            ? `Nenhuma divergência em ${integrityReport.verified_events} eventos com hash. ${integrityReport.coverage === "completa_desde_ativacao" ? "Cadeia completa desde a ativação." : "Verificação limitada à janela recente; elo anterior não incluído."}`
            : integrityReport.status === "divergente"
              ? `${integrityReport.mismatches} divergência(s) detectada(s) entre ${integrityReport.scanned_events} registros consultados.`
              : "Ainda não há eventos encadeados nesta seleção."}
          {integrityReport.legacy_events > 0 ? ` ${integrityReport.legacy_events} registro(s) legado(s) sem hash.` : ""}
        </p>}
        {integrityError && <p className="mt-2 text-sm text-destructive" role="alert">{integrityError}</p>}
      </div>
      <Button variant="outline" onClick={() => void runIntegrityCheck()} disabled={integrityLoading}>
        <ShieldCheckIcon data-icon="inline-start" className={integrityLoading ? "animate-pulse" : undefined} />
        {integrityLoading ? "Verificando..." : "Verificar integridade"}
      </Button>
    </section>

    <Card className="overflow-hidden rounded-xl border-petrobras-fluorescent-green/10 bg-petrobras-fluorescent-green/5 py-0 shadow-sm">
      <CardHeader className="gap-4 border-b border-petrobras-fluorescent-green/10 bg-petrobras-fluorescent-green/10 px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base"><span className="size-2 rounded-full bg-primary" />Registros de auditoria</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">Refine os eventos por contexto, resultado ou período.</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="outline" onClick={() => void mutate()} disabled={isValidating}><RefreshCwIcon data-icon="inline-start" className={isValidating ? "animate-spin" : undefined} />{isValidating ? "Atualizando..." : "Atualizar"}</Button>
            <ExportButton onClick={() => setExportOpen(true)} disabled={!logs.length} />
            <Button variant="ghost" size="sm" onClick={() => { setQuery(""); setAction("todos"); setEntity("todos"); setResult("todos"); setSource("todos"); setProjectName(""); setDateFrom(""); setDateTo(""); setPage(1) }} disabled={!query && action === "todos" && entity === "todos" && result === "todos" && source === "todos" && !projectName && !dateFrom && !dateTo}><FilterIcon data-icon="inline-start" />Limpar filtros</Button>
          </div>
        </div>
        <div className="grid w-full min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative min-w-0"><SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-9 pl-9 text-sm" aria-label="Buscar nos logs" placeholder="Usuário, ação ou identificador" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} /></div>
          <select aria-label="Filtrar por ação" className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={action} onChange={(event) => { setAction(event.target.value); setPage(1) }}><option value="todos">Todas as ações</option>{actions.map((item) => <option key={item} value={item}>{displayAction(item)}</option>)}</select>
          <select aria-label="Filtrar por entidade" className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={entity} onChange={(event) => { setEntity(event.target.value); setPage(1) }}><option value="todos">Todas as entidades</option>{entities.map((item) => <option key={item} value={item}>{displayEntity(item)}</option>)}</select>
                    <select aria-label="Filtrar por resultado" className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={result} onChange={(event) => { setResult(event.target.value); setPage(1) }}><option value="todos">Todos os resultados</option><option value="sucesso">Sucesso</option><option value="erro">Falha</option><option value="informativo">Informativo</option></select>
          <select aria-label="Filtrar por origem do registro" className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={source} onChange={(event) => { setSource(event.target.value); setPage(1) }}><option value="todos">Todas as origens</option><option value="servidor">Servidor</option><option value="interface">Interface informativa</option><option value="legado">Registros legados</option></select>
          <label className="grid min-w-0 gap-1"><span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Área de Rede</span>
<Input className="h-9 min-w-0 text-sm" aria-label="Pesquisar pela área de rede" placeholder="Todas as áreas" value={projectName} onChange={(event) => { setProjectName(event.target.value); setPage(1) }} /></label>
          <div className="flex items-end gap-2 md:col-span-2 xl:col-span-3"><div className="grid min-w-0 flex-1 gap-1"><span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Período inicial</span><Input type="date" className="h-9 min-w-0 text-sm" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} /></div><span className="pb-2 text-xs text-muted-foreground">até</span><div className="grid min-w-0 flex-1 gap-1"><span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Período final</span><Input type="date" className="h-9 min-w-0 text-sm" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} /></div></div>
        </div>
      </CardHeader>
      <CardContent className="p-0"><div className="hidden grid-cols-[1.4fr_1.1fr_1fr_0.8fr_1.2fr] gap-4 border-b bg-muted/10 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:grid"><span>Evento / entidade</span><span>Usuário</span><span>Identificador</span><span>Resultado</span><span className="text-right">Data e hora</span></div><div className="divide-y">{logs.length ? logs.map((log) => <div className="grid gap-3 px-5 py-4 transition-colors hover:bg-primary/[0.03] md:grid-cols-[1.4fr_1.1fr_1fr_0.8fr_1.2fr] md:items-center md:gap-4" key={log.id}>        <div><p className="font-medium">{displayAction(log.acao)}</p><p className="mt-1 text-xs text-muted-foreground">{log.acao === "cav4_authorization" ? "Sessão de acesso autorizada com sucesso" : `${displayEntity(log.entidade)}${log.entidadeId ? ` · ${displayEntityId(log, projectNames)}` : ""}`}</p><p className="mt-1 text-xs text-muted-foreground/80">{friendlyLogSummary(log)} · Origem: {auditOrigin(log)}</p></div><div className="flex items-center gap-2 text-sm"><span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{(log.userName ?? log.userId ?? "?").charAt(0).toUpperCase()}</span><span className="truncate">{log.userName ?? log.userId ?? "Usuário não identificado"}</span></div><span className="text-xs text-muted-foreground">{displayEntityId(log, projectNames)}</span><Badge variant={log.resultado === "erro" ? "destructive" : "secondary"} className="w-fit">{log.resultado === "informativo" ? "Informativo" : log.resultado === "erro" ? "Falha" : "Sucesso"}</Badge><div className="flex items-center justify-between gap-2 md:justify-end"><time className="text-sm text-muted-foreground md:text-right" dateTime={log.criadoEm}>{new Date(log.criadoEm).toLocaleString("pt-BR")}</time><Button variant="ghost" size="sm" className="shrink-0" aria-label={`Ver detalhes do evento ${displayAction(log.acao)}`} onClick={() => setSelectedLog(log)}><EyeIcon data-icon="inline-start" />Detalhes</Button></div></div>) : <div className="p-12 text-center text-muted-foreground">Nenhum evento encontrado para os filtros informados.</div>}</div></CardContent>
      {pagination.totalPages > 1 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3 sm:px-5">
        <p className="text-sm text-muted-foreground">Página {pagination.page} de {pagination.totalPages} · {pagination.total} registros</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={pagination.page <= 1 || isValidating} aria-label="Ir para a página anterior">
            <ChevronLeftIcon data-icon="inline-start" />Anterior
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} disabled={pagination.page >= pagination.totalPages || isValidating} aria-label="Ir para a próxima página">
            Próxima<ChevronRightIcon data-icon="inline-end" />
          </Button>
        </div>
      </div>}
    </Card>

    <ExportFieldsDialog
      open={exportOpen}
      onOpenChange={setExportOpen}
      title="logs de auditoria"
      fields={exportFields}
      defaultFormats={["csv"]}
      onConfirm={(fields, formats) => void Promise.all(formats.map((format) => downloadLogExport(logs, fields, format, projectNames)))}
    />

    <Dialog open={Boolean(selectedLog)} onOpenChange={(open) => { if (!open) setSelectedLog(null) }}>
<DialogContent className="top-8 bottom-8 w-[calc(100vw-2rem)] max-w-6xl translate-y-0 overflow-y-auto border-primary/20 p-0 shadow-[0_18px_60px_color-mix(in_oklch,var(--petrobras-green)_18%,transparent)]">
  {selectedLog && <>
  <DialogHeader className="relative border-b-4 border-b-petrobras-yellow bg-petrobras-green px-6 py-5 pr-12 text-primary-foreground sm:px-8">
            <div className="flex flex-wrap items-center gap-2">
<Badge variant="secondary" className="bg-primary-foreground/15 text-primary-foreground">Evento de auditoria</Badge>
  <Badge variant="outline" className={selectedLog.resultado === "erro" ? "border-destructive/30 text-destructive" : "border-petrobras-yellow/70 bg-petrobras-yellow/15 text-primary-foreground"}>
                {selectedLog.resultado === "informativo" ? "Informativo" : selectedLog.resultado === "erro" ? "Falha" : "Sucesso"}
              </Badge>
            </div>
<DialogTitle className="text-xl text-primary-foreground sm:text-2xl">{displayAction(selectedLog.acao)}</DialogTitle>
  <DialogDescription className="text-primary-foreground/80">{friendlyLogSummary(selectedLog)} Origem: {auditOrigin(selectedLog)}.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-6 px-6 py-6 text-sm sm:px-8">
            <section className="grid gap-3 sm:grid-cols-2" aria-label="Resumo do evento">
              <div className="rounded-xl border border-primary/15 bg-primary/[0.035] p-4 sm:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Entidade</span>
                <p className="mt-1 font-medium">{selectedLog.acao === "cav4_authorization" ? "Sessão de acesso autorizada" : displayEntity(selectedLog.entidade)}</p>
              </div>
              <div className="min-w-0 rounded-xl border bg-muted/20 p-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Identificador</span>
                <p className="mt-1 break-all font-mono text-xs leading-5">{displayEntityId(selectedLog, projectNames)}</p>
              </div>
              <div className="rounded-xl border bg-muted/20 p-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Data e hora</span>
                <p className="mt-1 font-medium">{new Date(selectedLog.criadoEm).toLocaleString("pt-BR")}</p>
              </div>
            </section>
            <section className="grid gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-2" aria-label="Contexto do usuário">
              <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Usuário</span><p className="mt-1 font-medium">{selectedLog.userName ?? selectedLog.userId ?? "Usuário não identificado"}</p></div>
              {selectedLog.userEmail && <div className="min-w-0"><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">E-mail</span><p className="mt-1 break-all font-mono text-xs leading-5">{selectedLog.userEmail}</p></div>}
              <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rota / método</span><p className="mt-1 break-all font-mono text-xs leading-5">{selectedLog.metodoHttp ?? (selectedLog.acao === "cav4_authorization" ? "GET" : "")} {selectedLog.rota ?? (selectedLog.acao === "cav4_authorization" ? "/api/auth/cav4/callback" : "—")}</p></div>
              <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ID de correlação</span><p className="mt-1 break-all font-mono text-xs leading-5">{selectedLog.correlacaoId || "Não informado"}</p></div>
              <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Duração</span><p className="mt-1 font-mono text-xs leading-5">{selectedLog.duracaoMs == null ? "Não informada" : `${selectedLog.duracaoMs.toFixed(2)} ms`}</p></div>
              <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Origem do registro</span><p className="mt-1 font-medium">{auditOrigin(selectedLog)}</p></div>
              <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Integridade</span><p className="mt-1 font-medium">{hasIntegrityHash(selectedLog) ? "Hash encadeado SHA-256 disponível; não verificado nesta tela" : "Registro anterior à cadeia de integridade"}</p></div>
              {selectedLog.ipAddress && <div><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">IP de origem</span><p className="mt-1 font-mono text-xs leading-5">{selectedLog.ipAddress}</p></div>}
            </section>
            <section className="grid gap-3 border-t pt-5" aria-label="Detalhes técnicos do evento">
              <div><h3 className="font-semibold">Detalhes técnicos</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">Use o ID de correlação para localizar a requisição nos logs do servidor. Dados sensíveis de entrada não são registrados aqui.</p></div>
              <pre className="max-h-72 overflow-auto rounded-lg border bg-muted/30 p-4 font-mono text-xs leading-5 text-foreground whitespace-pre-wrap break-words">{formatLogDetails(selectedLog.detalhes)}</pre>
            </section>
            {selectedLog.acao === "cav4_authorization" && (() => {
              let parsed: Record<string, unknown> | null = null
              try {
                parsed = typeof selectedLog.detalhes === "string" && selectedLog.detalhes ? JSON.parse(selectedLog.detalhes) as Record<string, unknown> : null
              } catch { /* ignore malformed audit metadata */ }
              if (!parsed) return null
              const message = typeof parsed.message === "string" ? parsed.message : null
                          const profileChanged = parsed.profile_changed === true
                          const fieldLabels: Record<string, string> = {
                            user_login: "Login funcional",
                            email: "E-mail",
                            registered_profile: "Perfil anterior",
                            selected_profile: "Perfil atribuído",
                            profile_changed: "Houve troca de perfil",
                            roles_received: "Papéis CAV4 recebidos",
                            provider: "Provedor",
                          }
                          const entries = Object.entries(parsed).filter(([key]) => key !== "message")
                          return <section className="grid gap-4 border-t pt-5" aria-label="Detalhes da autorização">
                            <div>
                              <h3 className="font-semibold">Detalhes da autorização</h3>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {profileChanged
                                  ? "O perfil do usuário foi alterado pelo CAV4. O perfil anterior foi substituído pelo de maior grandeza."
                                  : "Informações complementares registradas pelo CAV4."}
                              </p>
                            </div>
                            {message && <div className="rounded-xl border border-primary/20 bg-primary/[0.05] px-4 py-3"><p className="leading-6">{message}</p></div>}
                            {entries.length > 0 && <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{entries.map(([key, value]) => {
                              const displayValue = key === "profile_changed"
                                ? (value ? "Sim" : "Não")
                                : Array.isArray(value) ? value.join(", ") : String(value ?? "—")
                              return <div key={key} className="min-w-0">
                                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{fieldLabels[key] ?? key}</dt>
                                <dd className={`mt-1 break-all font-mono text-xs leading-5${key === "selected_profile" && profileChanged ? " font-semibold text-primary" : ""}`}>{displayValue}</dd>
                              </div>
                            })}</dl>}
                          </section>
                        })()}
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </PageLayout>
}
