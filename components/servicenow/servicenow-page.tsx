"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import useSWR from "swr"
import { ActivityIcon, ArrowRightIcon, CheckCircle2Icon, ChevronLeftIcon, ChevronRightIcon, Clock3Icon, FolderKeyIcon, HistoryIcon, SearchIcon, ShieldCheckIcon, XIcon, TriangleAlertIcon, UsersRoundIcon } from "lucide-react"
import { toast } from "sonner"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ExportButton, ExportFieldsDialog, type ExportField, type ExportFormat } from "@/components/export-fields-dialog"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageHeader, PageLayout } from "@/components/shared/page-layout"
import { AccessOperationsTable } from "@/components/servicenow/access-operations-table"
import { PendingRitmsTable } from "@/components/servicenow/pending-ritms-table"
import { RitmAuditTimeline } from "@/components/servicenow/ritm-audit-timeline"
import { RitmValidationChecklist, type RitmValidationCheck } from "@/components/servicenow/ritm-validation-checklist"
import { RitmWorkflow, type WorkflowStep } from "@/components/servicenow/ritm-workflow"
import { ApiError, recordAuditEvent as persistAuditEvent } from "@/lib/api-client"
import { serviceNowGateway, type PendingServiceNowRitm, type ServiceNowAuditEntry, type ServiceNowGateway, type ServiceNowOperationRun, type ServiceNowQueryLog, type ServiceNowRitm } from "@/lib/servicenow"
import { getServiceNowStatusTextClass } from "@/components/servicenow/status-colors"


function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
}

const historyExportFields: ExportField[] = [
  { key: "ritmNumber", label: "RITM" },
  { key: "timestamp", label: "Data e hora" },
  { key: "actor", label: "Usuário (chave)" },
  { key: "action", label: "Ação" },
]
const HISTORY_PAGE_SIZE = 10

function escapeHistoryCsv(value: string) {
  const safeValue = /^[=+@\t\r-]/.test(value) ? `'${value}` : value
  return `"${safeValue.replaceAll('"', '""')}"`
}

function escapeHistoryHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;")
}

export function ServiceNowPage({ gateway = serviceNowGateway }: { gateway?: ServiceNowGateway } = {}) {
  const [ritmNumber, setRitmNumber] = useState("")
  const [activeRitm, setActiveRitm] = useState<ServiceNowRitm | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [autoStartedFromQueue, setAutoStartedFromQueue] = useState(false)
  const [queryMessage, setQueryMessage] = useState("")
  const [activeTab, setActiveTab] = useState("consulta")
  const [pendingRitmsPage, setPendingRitmsPage] = useState(1)
  const [pendingRitmsStatus, setPendingRitmsStatus] = useState("todos")
  const [manualRitmRows, setManualRitmRows] = useState<PendingServiceNowRitm[] | null>(null)
  const [manualSearchRevision, setManualSearchRevision] = useState(0)
  const pendingRitmsGridRef = useRef<HTMLDivElement>(null)
  const [queryLogs, setQueryLogs] = useState<ServiceNowQueryLog[]>([])
  const [persistedAuditEvents, setPersistedAuditEvents] = useState<ServiceNowAuditEntry[]>([])
  const [isLoadingLogs, setIsLoadingLogs] = useState(false)
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [historyError, setHistoryError] = useState("")
  const [historyRitmFilter, setHistoryRitmFilter] = useState("")
  const [historyPage, setHistoryPage] = useState(1)
  const [exportOpen, setExportOpen] = useState(false)
  const [operationRuns, setOperationRuns] = useState<Record<string, ServiceNowOperationRun>>({})
  const [auditEvents, setAuditEvents] = useState<ServiceNowAuditEntry[]>([])
  const [ticketStatus, setTicketStatus] = useState<ServiceNowRitm["status"]>("Aberto")
  const [isTicketUpdateDialogOpen, setIsTicketUpdateDialogOpen] = useState(false)
  const [isUpdatingTicket, setIsUpdatingTicket] = useState(false)
  const attemptCounts = useRef<Record<string, number>>({})
  const pageAccessLogged = useRef(false)

  useEffect(() => {
    if (pageAccessLogged.current) return
    pageAccessLogged.current = true
    void persistAuditEvent({
      action: "servicenow_pagina_acessada",
      entity: "servicenow",
      entity_id: "integracoes/servicenow",
      details: { action_label: "Acessou a página do ServiceNow" },
    }).catch(() => undefined)
  }, [])

  const validationChecks = useMemo<RitmValidationCheck[]>(() => {
    if (!activeRitm) return []
    const validResponsibles = activeRitm.responsibles.filter((person) => person.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person.email)).length
    const validGroups = activeRitm.accessGroups.filter((group) => group.name.trim() && group.members >= 0 && group.permission && group.operation).length
    const validAttributes = activeRitm.networkArea.attributes.filter((attribute) => attribute.label.trim() && attribute.value.trim()).length
    return [
      { label: "Identificação da solicitação", detail: `RITM ${activeRitm.ritmNumber} · solicitação ${activeRitm.requestNumber || "sem número"}`, valid: /^RITM\d{5,}$/i.test(activeRitm.ritmNumber) && Boolean(activeRitm.requestNumber) },
      { label: "Área e caminho de rede", detail: `${activeRitm.networkArea.name} · ${activeRitm.networkArea.path}`, valid: Boolean(activeRitm.networkArea.name.trim() && activeRitm.networkArea.path.trim() && activeRitm.networkArea.responsibleArea.trim()) },
      { label: "Atributos para provisionamento", detail: `${validAttributes} atributo(s) da área disponíveis para o fluxo.`, valid: activeRitm.networkArea.attributes.length > 0 && validAttributes === activeRitm.networkArea.attributes.length },
      { label: "Responsáveis identificados", detail: `${validResponsibles} de ${activeRitm.responsibles.length} contatos com nome e e-mail válidos.`, valid: activeRitm.responsibles.length > 0 && validResponsibles === activeRitm.responsibles.length },
      { label: "Grupos e permissões", detail: `${validGroups} de ${activeRitm.accessGroups.length} grupos com operação e permissão definidas.`, valid: activeRitm.accessGroups.length > 0 && validGroups === activeRitm.accessGroups.length },
    ]
  }, [activeRitm])

  const validationPassed = activeRitm !== null && validationChecks.length > 0 && validationChecks.every((check) => check.valid)
  const completedGroupCount = activeRitm?.accessGroups.filter((group) => (operationRuns[group.id]?.status ?? group.status) === "Concluído").length ?? 0
  const failedGroupCount = activeRitm?.accessGroups.filter((group) => operationRuns[group.id]?.status === "Falha").length ?? 0
  const pendingOperationCount = activeRitm ? activeRitm.accessGroups.length - completedGroupCount : 0
  const allGroupsComplete = Boolean(activeRitm && activeRitm.accessGroups.length > 0 && completedGroupCount === activeRitm.accessGroups.length)

  const workflowSteps: WorkflowStep[] = activeRitm ? [
    { label: "RITM localizado", detail: `${activeRitm.ritmNumber} encontrado na consulta.`, status: "Concluído" },
    { label: "Dados validados", detail: `${validationChecks.filter((check) => check.valid).length} de ${validationChecks.length} verificações aprovadas.`, status: validationPassed ? "Concluído" : "Falha" },
    { label: "Acessos processados", detail: `${completedGroupCount} de ${activeRitm.accessGroups.length} grupos concluídos.`, status: failedGroupCount > 0 ? "Falha" : allGroupsComplete ? "Concluído" : completedGroupCount > 0 || Object.values(operationRuns).some((run) => run.status === "Processando") ? "Em andamento" : "Pendente" },
    { label: "Chamado atualizado", detail: ticketStatus === "Concluído" ? "Status do RITM atualizado." : allGroupsComplete ? "A atualização está liberada." : "Disponível após concluir todos os grupos.", status: ticketStatus === "Concluído" ? "Concluído" : ticketStatus === "Falha" ? "Falha" : allGroupsComplete ? "Em andamento" : "Pendente" },
  ] : []

  const filteredHistoryRows = useMemo(() => {
    const queryRows = queryLogs.map((log) => ({
      id: `query-${log.id}`,
      ritmNumber: log.ritmNumber,
      timestamp: log.timestamp,
      actor: log.actor,
      action: "Pesquisou RITM",
    }))
    const auditRows = persistedAuditEvents
      .filter((event) => event.action && event.action !== "servicenow_ritm_query" && event.action !== "servicenow_pending_ritms_read")
      .map((event) => ({
        id: `audit-${event.id}`,
        ritmNumber: event.ritmNumber,
        timestamp: event.timestamp,
        actor: event.actor,
        action: event.title,
      }))
    const normalizedFilter = historyRitmFilter.trim().toLocaleLowerCase("pt-BR")
    return [...queryRows, ...auditRows]
      .filter((entry) => entry.ritmNumber.toLocaleLowerCase("pt-BR").includes(normalizedFilter))
      .toSorted((left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp))
  }, [historyRitmFilter, persistedAuditEvents, queryLogs])

  const historyPageCount = Math.max(1, Math.ceil(filteredHistoryRows.length / HISTORY_PAGE_SIZE))
  const currentHistoryPage = Math.min(historyPage, historyPageCount)
  const historyPageStart = (currentHistoryPage - 1) * HISTORY_PAGE_SIZE
  const visibleHistoryRows = filteredHistoryRows.slice(historyPageStart, historyPageStart + HISTORY_PAGE_SIZE)

  function exportHistory(fields: string[], formats: ExportFormat[]) {
    const labels = Object.fromEntries(historyExportFields.map((field) => [field.key, field.label]))
    const rows = filteredHistoryRows.map((entry) => {
      const values: Record<string, string> = {
        ritmNumber: entry.ritmNumber,
        timestamp: formatTimestamp(entry.timestamp),
        actor: entry.actor || "Chave não identificada",
        action: entry.action,
      }
      return fields.map((field) => values[field] ?? "")
    })
    const headers = fields.map((field) => labels[field] ?? field)
    void persistAuditEvent({
      action: "servicenow_historico_exportado",
      entity: "servicenow_historico",
      entity_id: historyRitmFilter.trim() || "todos",
      details: {
        action_label: "Exportou histórico e auditoria do ServiceNow",
        formatos: formats,
        campos: fields,
        resultados: rows.length,
        filtro_ritm: historyRitmFilter.trim() || null,
      },
    }).catch(() => undefined)
    formats.forEach((format) => {
      if (format === "pdf") {
        const printWindow = window.open("", "_blank", "width=900,height=700")
        if (!printWindow) {
          toast.error("Permita pop-ups para gerar o PDF.")
          return
        }
        printWindow.document.write(`<html lang="pt-BR"><head><title>Histórico e auditoria — ServiceNow</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#17212b}h1{font-size:20px}p{font-size:12px;color:#58636d}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #cbd2d8;padding:7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#f1f4f6}tr{break-inside:avoid}</style></head><body><h1>Histórico e auditoria — ServiceNow</h1><p>Gerado em ${escapeHistoryHtml(formatTimestamp(new Date().toISOString()))} · ${rows.length} registro(s)</p><table><thead><tr>${headers.map((header) => `<th>${escapeHistoryHtml(header)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${escapeHistoryHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`)
        printWindow.document.close()
        printWindow.focus()
        printWindow.addEventListener("afterprint", () => printWindow.close(), { once: true })
        window.setTimeout(() => printWindow.print(), 200)
        return
      }

      const content = format === "csv"
        ? `\ufeff${[headers.map(escapeHistoryCsv).join(";"), ...rows.map((row) => row.map(escapeHistoryCsv).join(";"))].join("\r\n")}`
        : [headers.join(" | "), ...rows.map((row) => row.join(" | "))].join("\n")
      const mimeType = format === "csv" ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8"
      const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
      const link = document.createElement("a")
      link.href = url
      link.download = `servicenow-historico-${new Date().toISOString().slice(0, 10)}.${format}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  const { data: pendingRitms = { items: [], page: pendingRitmsPage, limit: 15 as const, hasNext: false }, error: pendingRitmsError, isValidating: isLoadingPendingRitms } = useSWR(
    ["servicenow", "pending-ritms", pendingRitmsPage, pendingRitmsStatus],
    () => gateway.listPendingRitms(pendingRitmsPage, pendingRitmsStatus === "todos" ? undefined : pendingRitmsStatus),
    { revalidateOnFocus: false, keepPreviousData: true },
  )
  useEffect(() => {
  if (manualRitmRows !== null) {
    pendingRitmsGridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }
  }, [manualRitmRows])

  function recordAuditEvent(input: Omit<ServiceNowAuditEntry, "id" | "timestamp" | "actor">) {
    setAuditEvents((current) => [{ ...input, id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, timestamp: new Date().toISOString(), actor: "Sessão atual" }, ...current])
  }

  function handlePendingRitmSelection(request: PendingServiceNowRitm) {
    const selectedRitm = String(request.IDENTIFICADOR_PAI ?? "").trim().toUpperCase()
    recordAuditEvent({ ritmNumber: selectedRitm, category: "Consulta", title: "RITM selecionado no grid", description: "O registro foi aberto para visualização.", status: "Concluído" })
    void persistAuditEvent({
      action: "servicenow_ritm_selected",
      entity: "servicenow_ritm",
      entity_id: selectedRitm,
      details: { action_label: "Selecionou RITM no grid" },
    }).then(() => {
      if (historyLoaded) void loadQueryLogs()
    }).catch(() => undefined)

    setActiveRitm(null)
    setAutoStartedFromQueue(false)
  }

  async function loadRitmDetails(value: string) {
    const normalizedRitm = value.trim().toUpperCase()
    setRitmNumber(normalizedRitm)
    setManualSearchRevision((revision) => revision + 1)
    setAutoStartedFromQueue(false)
    if (!/^RITM\d{5,}$/i.test(normalizedRitm)) {
      setQueryMessage("Informe um número de RITM válido, como RITM0012345.")
      setActiveRitm(null)
      return
    }

    setIsSearching(true)
    setQueryMessage("")
    setActiveRitm(null)
    setManualRitmRows(null)
    setOperationRuns({})
    setAuditEvents([])
    setTicketStatus("Aberto")
    attemptCounts.current = {}
    try {
      const requests = await gateway.findRitm(normalizedRitm)
      void persistAuditEvent({
        action: "servicenow_ritm_query",
        entity: "servicenow_ritm",
        entity_id: normalizedRitm,
        result: "sucesso",
        details: {
          action_label: "Consultou RITM no ServiceNow",
          localizado: requests.length > 0,
          quantidade: requests.length,
        },
      }).catch(() => undefined)
      setManualRitmRows(requests.map((request) => ({ ...request, origemConsultaManual: true })))
      if (requests.length === 0) {
        setQueryMessage("RITM não localizado. Confira o número e tente novamente.")
      }
    } catch (error) {
      void persistAuditEvent({
        action: "servicenow_ritm_query",
        entity: "servicenow_ritm",
        entity_id: normalizedRitm,
        result: "erro",
        details: { action_label: "Falha ao consultar RITM no ServiceNow" },
      }).catch(() => undefined)
      const message = error instanceof ApiError
        ? error.message
        : "O serviço não respondeu à consulta. Verifique a integração antes de tentar novamente."
      setQueryMessage(message)
    } finally {
      setIsSearching(false)
      if (historyLoaded) void loadQueryLogs()
    }
  }

  async function searchRitm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await loadRitmDetails(ritmNumber)
  }

  function clearRitmSearch() {
    setRitmNumber("")
    setQueryMessage("")
    setManualRitmRows(null)
    setManualSearchRevision((revision) => revision + 1)
    setPendingRitmsPage(1)
    setPendingRitmsStatus("todos")
    setActiveRitm(null)
    setAutoStartedFromQueue(false)
    setOperationRuns({})
    setAuditEvents([])
    setTicketStatus("Aberto")
    attemptCounts.current = {}
  }

  async function loadQueryLogs() {
    setIsLoadingLogs(true)
    setHistoryError("")
    try {
      const [logs, events] = await Promise.all([
        gateway.listQueryLogs(),
        gateway.listAuditEvents(),
      ])
      setQueryLogs(logs)
      setPersistedAuditEvents(events)
      setHistoryPage(1)
      setHistoryLoaded(true)
    } catch {
      setHistoryError("Não foi possível carregar o histórico. Tente novamente.")
    } finally {
      setIsLoadingLogs(false)
    }
  }

  async function processGroup(groupId: string) {
    if (!activeRitm || !validationPassed) return
    const group = activeRitm.accessGroups.find((item) => item.id === groupId)
    if (!group) return

    const attempts = (attemptCounts.current[groupId] ?? 0) + 1
    attemptCounts.current[groupId] = attempts
    setOperationRuns((current) => ({ ...current, [groupId]: { status: "Processando", attempts, attemptedAt: new Date().toISOString() } }))

    try {
      const result = await gateway.processAccessOperation({
        ritmNumber: activeRitm.ritmNumber,
        requestNumber: activeRitm.requestNumber,
        groupId,
        operation: group.operation,
        networkArea: activeRitm.networkArea,
        responsibles: activeRitm.responsibles,
      })
      if (result.status === "Falha") {
        const category = result.failureCategory ?? "Integração"
        setOperationRuns((current) => ({ ...current, [groupId]: { status: "Falha", attempts, attemptedAt: result.completedAt, failureCategory: category, message: result.message } }))
        recordAuditEvent({ ritmNumber: activeRitm.ritmNumber, groupId, category: group.operation === "concessao" ? "Concessão" : "Revogação", title: "Falha ao processar grupo", description: `${category}: ${result.message}`, status: "Falha" })
        toast.error("Falha ao processar acesso", { description: "O grupo continua disponível para reprocessamento." })
        return
      }

      setOperationRuns((current) => ({ ...current, [groupId]: { status: "Concluído", attempts, attemptedAt: result.completedAt, message: result.message } }))
      recordAuditEvent({ ritmNumber: activeRitm.ritmNumber, groupId, category: group.operation === "concessao" ? "Concessão" : "Revogação", title: `${group.operation === "concessao" ? "Concessão" : "Revogação"} concluída`, description: result.message, status: "Concluído" })
      toast.success("Ação concluída", { description: result.message })
    } catch {
      const message = "Falha de comunicação com a integração. O grupo pode ser reprocessado."
      setOperationRuns((current) => ({ ...current, [groupId]: { status: "Falha", attempts, attemptedAt: new Date().toISOString(), failureCategory: "Integração", message } }))
      recordAuditEvent({ ritmNumber: activeRitm.ritmNumber, groupId, category: group.operation === "concessao" ? "Concessão" : "Revogação", title: "Falha de integração", description: message, status: "Falha" })
      toast.error("Falha ao processar acesso", { description: message })
    }
  }

  async function processGroups(groupIds: string[]) {
    await groupIds.reduce((queue, groupId) => queue.then(() => processGroup(groupId)), Promise.resolve())
  }

  async function updateRitmStatus() {
    if (!activeRitm || !allGroupsComplete || !validationPassed) return
    setIsUpdatingTicket(true)
    try {
      const result = await gateway.updateRitmStatus({ ritmNumber: activeRitm.ritmNumber, status: "Concluído" })
      setTicketStatus(result.status)
      recordAuditEvent({ ritmNumber: activeRitm.ritmNumber, category: "Atualização", title: result.status === "Concluído" ? "Status do chamado atualizado" : "Falha ao atualizar chamado", description: result.message, status: result.status })
      if (result.status === "Concluído") toast.success("Status atualizado", { description: result.message })
      else toast.error("Falha ao atualizar chamado", { description: result.message })
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível atualizar o chamado. Tente novamente após verificar a integração."
      setTicketStatus("Falha")
      recordAuditEvent({ ritmNumber: activeRitm.ritmNumber, category: "Atualização", title: "Falha ao atualizar chamado", description: message, status: "Falha" })
      toast.error("Falha ao atualizar chamado", { description: message })
    } finally {
      setIsUpdatingTicket(false)
    }
  }

  function handleTabChange(value: string) {
    setActiveTab(value)
    if (value === "historico" && !historyLoaded && !isLoadingLogs) void loadQueryLogs()
  }

  function handleNextAction() {
    if (!validationPassed) {
      document.getElementById("validacao-ritm")?.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }
    if (pendingOperationCount > 0) {
      document.getElementById("operacoes-acesso")?.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }
    if (ticketStatus !== "Concluído") {
      setIsTicketUpdateDialogOpen(true)
      return
    }
    setActiveTab("historico")
    if (!historyLoaded && !isLoadingLogs) void loadQueryLogs()
  }

  const nextAction = !validationPassed
    ? { title: "Revise os dados da solicitação", description: "Há informações obrigatórias ausentes ou inválidas. Corrija antes de processar os acessos.", label: "Revisar dados", icon: TriangleAlertIcon }
    : failedGroupCount > 0
      ? { title: `${failedGroupCount} grupo(s) precisam de atenção`, description: "Revise a categoria da falha e reprocesse os grupos afetados.", label: "Ir para reprocessamento", icon: TriangleAlertIcon }
      : pendingOperationCount > 0
        ? { title: `${pendingOperationCount} grupo(s) aguardam processamento`, description: "Selecione os grupos solicitados e confirme a operação em lote ou individualmente.", label: "Ir para acessos", icon: ArrowRightIcon }
      : ticketStatus === "Falha"
          ? { title: "Falha ao atualizar o chamado", description: "Revise a integração e tente registrar novamente a conclusão do RITM.", label: "Tentar atualização novamente", icon: TriangleAlertIcon }
          : ticketStatus !== "Concluído"
            ? { title: "Acessos concluídos; falta atualizar o chamado", description: "Registre o encerramento do RITM depois de confirmar as alterações nos grupos.", label: "Atualizar chamado", icon: ArrowRightIcon }
          : { title: "Atendimento concluído", description: "O RITM e os grupos estão concluídos. Consulte a trilha para revisar as atividades.", label: "Ver auditoria", icon: CheckCircle2Icon }

  const NextActionIcon = nextAction.icon
  const nextActionTone = failedGroupCount > 0 || ticketStatus === "Falha"
    ? "failure"
    : ticketStatus === "Concluído"
      ? "success"
      : "warning"

  return (
    <PageLayout className="w-full min-w-0 gap-3 pb-2">
      <PageHeader
        eyebrow="Integração · ServiceNow"
        title="Central de atendimento ServiceNow"
        description="Gerencie RITMs pendentes, valide solicitações de acesso e acompanhe cada etapa do atendimento."
        imageSide="right"
        className="min-h-[180px] gap-2 rounded-xl px-4 py-3 sm:px-5 sm:py-3"
      />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full min-w-0 gap-3">
        <TabsList aria-label="Seções da integração ServiceNow" className="h-11 w-full flex-wrap justify-start rounded-xl border border-petrobras-green/10 bg-muted/40 p-1 sm:w-fit">
          <TabsTrigger value="consulta" className="h-9 gap-2 rounded-lg px-4 text-sm data-active:bg-card data-active:text-primary data-active:shadow-sm"><SearchIcon aria-hidden="true" />Atendimento</TabsTrigger>
          <TabsTrigger value="historico" className="h-9 gap-2 rounded-lg px-4 text-sm data-active:bg-card data-active:text-primary data-active:shadow-sm"><HistoryIcon aria-hidden="true" />Histórico e auditoria</TabsTrigger>
        </TabsList>

        <TabsContent value="consulta" className="flex flex-col gap-3">
          <Card className="overflow-hidden rounded-2xl border-petrobras-orange/10 bg-petrobras-orange/5 py-0 shadow-[var(--sigac-shadow-surface)]">
            <CardHeader className="border-b border-petrobras-orange/10 bg-petrobras-orange/7 gap-1 px-4 py-3">
              <CardTitle className="flex items-center gap-2 text-sm"><span className="grid size-7 place-items-center rounded-lg bg-petrobras-green/10 text-primary"><SearchIcon aria-hidden="true" className="size-4" /></span>Buscar RITM por número</CardTitle>
              <CardDescription className="text-xs">Use a busca manual somente para solicitações que não aparecem na fila. Os dados do chamado e dos acessos são carregados automaticamente.</CardDescription>
            </CardHeader>
            <CardContent className="p-3">
              <form onSubmit={searchRitm} className="flex w-full flex-col gap-2 sm:max-w-4xl">
                <div className="flex min-w-0 flex-col gap-2">
                  <label htmlFor="ritm-number" className="text-xs font-medium">Número do RITM</label>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input id="ritm-number" name="ritmNumber" autoComplete="off" spellCheck={false} placeholder="Ex.: RITM0012345" value={ritmNumber} onChange={(event) => { setRitmNumber(event.target.value.toUpperCase()); if (queryMessage) setQueryMessage("") }} aria-describedby={queryMessage ? "ritm-help ritm-query-message" : "ritm-help"} aria-invalid={queryMessage.startsWith("Informe um número de RITM válido")} className="h-9 min-w-0 flex-1 rounded-lg border-petrobras-green/20 bg-background text-sm shadow-sm focus-visible:border-petrobras-green focus-visible:ring-petrobras-green/20" />
                    <Button type="submit" disabled={isSearching} className="h-9 rounded-lg px-4 font-semibold shadow-sm sm:min-w-36"><SearchIcon data-icon="inline-start" />{isSearching ? "Consultando…" : "Consultar RITM"}</Button>
                    {(ritmNumber || manualRitmRows !== null || queryMessage) ? <Button type="button" variant="outline" disabled={isSearching} onClick={clearRitmSearch} className="h-9 rounded-lg px-4"><XIcon data-icon="inline-start" />Limpar busca</Button> : null}
                  </div>
                  <span id="ritm-help" className="text-xs leading-5 text-muted-foreground">Apenas o identificador é necessário; as demais informações vêm do RITM.</span>
                </div>
              </form>
              {queryMessage ? <p id="ritm-query-message" role="alert" aria-live="polite" className="mt-4 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm leading-6 text-destructive">{queryMessage}</p> : null}
            </CardContent>
          </Card>

          <div ref={pendingRitmsGridRef}>
            <PendingRitmsTable key={manualSearchRevision} requests={manualRitmRows !== null ? [] : pendingRitms.items} manualRequests={manualRitmRows} page={manualRitmRows !== null ? 1 : pendingRitms.page} hasNext={manualRitmRows !== null ? false : pendingRitms.hasNext} onPageChange={setPendingRitmsPage} statusFilter={pendingRitmsStatus} onStatusChange={(status) => { setPendingRitmsPage(1); setPendingRitmsStatus(status) }} onSelectRequest={handlePendingRitmSelection} gateway={gateway} isRefreshing={manualRitmRows !== null ? false : isLoadingPendingRitms} error={manualRitmRows !== null ? "" : pendingRitmsError ? "Não foi possível carregar a fila de RITMs pendentes." : ""} />
          </div>

          {activeRitm ? <div id="ritm-details" tabIndex={-1} role="region" aria-label={`Detalhes do ${activeRitm.ritmNumber}`} className="flex scroll-mt-6 flex-col gap-4 outline-none" aria-live="polite">
            <section aria-label="Resumo do RITM" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Card className="rounded-xl border-petrobras-green/15 py-2 shadow-[var(--sigac-shadow-surface)]"><CardContent className="flex items-start justify-between gap-2 px-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">RITM</p><p className="mt-2 font-mono text-base font-semibold">{activeRitm.ritmNumber}</p><p className="mt-1 text-xs text-muted-foreground">Solicitação {activeRitm.requestNumber}</p></div><span className="rounded-lg bg-primary/10 p-2 text-primary"><FolderKeyIcon aria-hidden="true" className="size-5" /></span></CardContent></Card>
              <Card className="rounded-xl border-petrobras-green/15 py-2 shadow-[var(--sigac-shadow-surface)]"><CardContent className="flex items-start justify-between gap-2 px-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status do chamado</p><Badge variant="outline" className={`mt-2 ${getServiceNowStatusTextClass(ticketStatus)}`}>{ticketStatus}</Badge><p className="mt-2 text-xs text-muted-foreground">Aberto por {activeRitm.requestedBy}</p></div><span className="rounded-lg bg-petrobras-yellow/20 p-2 text-foreground"><ActivityIcon aria-hidden="true" className="size-5" /></span></CardContent></Card>
              <Card className="rounded-xl border-petrobras-green/15 py-2 shadow-[var(--sigac-shadow-surface)]"><CardContent className="flex items-start justify-between gap-2 px-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Área de rede</p><p className="mt-2 font-semibold leading-5">{activeRitm.networkArea.name}</p><p className="mt-1 text-xs text-muted-foreground">{activeRitm.networkArea.responsibleArea}</p></div><span className="rounded-lg bg-primary/10 p-2 text-primary"><ShieldCheckIcon aria-hidden="true" className="size-5" /></span></CardContent></Card>
              <Card className="rounded-xl border-petrobras-green/15 py-2 shadow-[var(--sigac-shadow-surface)]"><CardContent className="flex items-start justify-between gap-2 px-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Ações pendentes</p><p className="mt-2 font-mono text-xl font-semibold tabular-nums">{pendingOperationCount}</p><p className="mt-1 text-xs text-muted-foreground">{failedGroupCount ? `${failedGroupCount} falha(s) para revisar` : "Grupos para processar"}</p></div><span className="rounded-lg bg-petrobras-yellow/20 p-2 text-foreground"><Clock3Icon aria-hidden="true" className="size-5" /></span></CardContent></Card>
            </section>

            <RitmWorkflow steps={workflowSteps} />

            <Card className={`rounded-2xl border-petrobras-green/15 py-0 shadow-[var(--sigac-shadow-surface)] ${nextActionTone === "failure" ? "border-destructive/30 bg-destructive/[0.03]" : nextActionTone === "success" ? "border-success/25 bg-success/[0.03]" : "border-warning/35 bg-warning/[0.04]"}`}>
              <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg ${nextActionTone === "failure" ? "bg-destructive/10 text-destructive" : nextActionTone === "success" ? "bg-success/10 text-success" : "bg-warning/20 text-warning-foreground"}`}><NextActionIcon aria-hidden="true" className="size-5" /></span>
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Próxima ação recomendada</p><h2 className="mt-1 text-base font-semibold text-balance">{nextAction.title}</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">{nextAction.description}</p></div>
                </div>
                <Button variant={failedGroupCount || !validationPassed ? "outline" : "default"} className="shrink-0" onClick={handleNextAction}>{nextAction.label}<ArrowRightIcon data-icon="inline-end" /></Button>
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
              <Card className="rounded-2xl border-petrobras-green/15 py-0 shadow-[var(--sigac-shadow-surface)]">
                <CardHeader className="border-b border-petrobras-green/10 bg-petrobras-green/5 px-4 py-3"><CardTitle className="text-sm">Dados da área de rede</CardTitle><CardDescription className="text-xs">Informações da solicitação que orientam a execução.</CardDescription></CardHeader>
                <CardContent className="flex flex-col gap-4 p-4">
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Caminho de rede</p><code className="mt-2 block break-all rounded-lg border border-border bg-muted/50 px-3 py-2 font-mono text-xs leading-5">{activeRitm.networkArea.path || "Não informado"}</code></div>
                  <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Descrição</p><p className="mt-1 text-sm leading-6">{activeRitm.networkArea.description || "Sem descrição informada."}</p></div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Atributos retornados</p>
                    {activeRitm.networkArea.attributes?.length ? <dl className="mt-2 grid gap-2 sm:grid-cols-2">{activeRitm.networkArea.attributes.map((attribute) => <div key={attribute.label} className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2"><dt className="text-xs text-muted-foreground">{attribute.label}</dt><dd className="mt-1 break-words text-sm font-medium">{attribute.value}</dd></div>)}</dl> : <p className="mt-1 text-xs leading-5 text-muted-foreground">Nenhum atributo adicional foi fornecido pela integração.</p>}
                  </div>
                  {activeRitm.queryInfo ? <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"><span>Origem: {activeRitm.queryInfo.source}</span><time dateTime={activeRitm.queryInfo.queriedAt}>Consultado em {formatTimestamp(activeRitm.queryInfo.queriedAt)}</time>{typeof activeRitm.queryInfo.durationMs === "number" ? <span>{activeRitm.queryInfo.durationMs} ms</span> : null}{activeRitm.queryInfo.correlationId ? <span className="font-mono">ID de correlação: {activeRitm.queryInfo.correlationId}</span> : null}</div> : null}
                  <Separator />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Clock3Icon aria-hidden="true" className="size-4" /><span>Solicitação criada em {formatTimestamp(activeRitm.requestedAt)}</span><span aria-hidden="true">·</span><span>{activeRitm.networkArea.responsibleArea}</span></div>
                </CardContent>
              </Card>
              <RitmValidationChecklist checks={validationChecks} />
            </div>

            <Card className="rounded-2xl border-petrobras-green/15 py-0 shadow-[var(--sigac-shadow-surface)]">
              <CardHeader className="border-b border-petrobras-green/10 bg-petrobras-green/5 px-4 py-3"><CardTitle className="flex items-center gap-2 text-sm"><UsersRoundIcon aria-hidden="true" className="size-4 text-primary" />Responsáveis pela área</CardTitle><CardDescription className="text-xs">Contatos responsáveis informados na solicitação.</CardDescription></CardHeader>
              <CardContent className="grid gap-0 divide-y sm:grid-cols-2 sm:divide-y-0 sm:divide-x">{activeRitm.responsibles.map((person) => <div key={person.email} className="flex flex-col gap-1 px-4 py-3"><div className="flex items-center justify-between gap-3"><p className="truncate text-sm font-medium">{person.name}</p><Badge variant="outline" className="w-fit shrink-0">{person.role}</Badge></div><a className="sigac-focus-ring inline-block max-w-full truncate rounded-sm text-xs text-muted-foreground underline-offset-4 hover:underline" href={`mailto:${person.email}`}>{person.email}</a></div>)}</CardContent>
            </Card>

            <AccessOperationsTable key={activeRitm.ritmNumber} groups={activeRitm.accessGroups} runs={operationRuns} canProcess={validationPassed} autoSelectPending={autoStartedFromQueue} onProcess={processGroups} />

            <RitmAuditTimeline events={auditEvents.filter((event) => event.ritmNumber === activeRitm.ritmNumber)} />
          </div> : null}
        </TabsContent>

        <TabsContent value="historico" className="flex flex-col gap-3">
          <Card className="overflow-hidden rounded-2xl border-petrobras-teal/15 bg-petrobras-teal/8 py-0 shadow-[var(--sigac-shadow-surface)]">
            <CardHeader className="flex flex-col gap-3 border-b border-petrobras-teal/12 bg-petrobras-teal/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex flex-col gap-1"><CardTitle className="flex items-center gap-2 text-base"><HistoryIcon aria-hidden="true" className="size-4 text-petrobras-teal" />Histórico de atividades</CardTitle><CardDescription>Registro somente para consulta das pesquisas, seleções e ações realizadas no ServiceNow.</CardDescription></div><ExportButton onClick={() => setExportOpen(true)} disabled={isLoadingLogs || filteredHistoryRows.length === 0} /></CardHeader>
            <CardContent className="flex flex-col gap-4 p-4">
              <div className="flex max-w-xl flex-col gap-2"><label htmlFor="history-ritm-filter" className="text-sm font-medium">Filtrar por RITM</label><Input id="history-ritm-filter" value={historyRitmFilter} onChange={(event) => { setHistoryRitmFilter(event.target.value.toUpperCase()); setHistoryPage(1) }} placeholder="Ex.: RITM0012345" className="h-9 rounded-lg border-petrobras-green/20 bg-background text-sm shadow-sm focus-visible:border-petrobras-green focus-visible:ring-petrobras-green/20" /></div>
              {isLoadingLogs ? <p role="status" className="py-2 text-sm text-muted-foreground">Carregando histórico…</p> : null}
              {historyError ? <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"><p>{historyError}</p><Button size="sm" variant="outline" onClick={() => void loadQueryLogs()}>Tentar novamente</Button></div> : null}
              {!isLoadingLogs && !historyError && filteredHistoryRows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma atividade corresponde ao RITM informado.</p> : null}
              {filteredHistoryRows.length > 0 ? <div className="overflow-x-auto rounded-lg border border-border/70"><Table className="min-w-[880px] [&_th]:h-10 [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_td]:px-3 [&_td]:py-2.5"><TableCaption className="sr-only">Pesquisas e seleções de RITM, com chave do usuário responsável.</TableCaption><TableHeader><TableRow className="bg-muted/20 hover:bg-muted/20"><TableHead className="w-40">RITM</TableHead><TableHead className="w-56">Data e hora</TableHead><TableHead className="w-72">Usuário (chave)</TableHead><TableHead className="w-64">Ação</TableHead></TableRow></TableHeader><TableBody>{visibleHistoryRows.map((entry) => <TableRow key={entry.id}><TableCell className="whitespace-nowrap font-mono text-sm font-medium">{entry.ritmNumber}</TableCell><TableCell className="whitespace-nowrap"><time className="text-sm text-muted-foreground" dateTime={entry.timestamp}>{formatTimestamp(entry.timestamp)}</time></TableCell><TableCell className="max-w-72 truncate font-mono text-sm" title={entry.actor}>{entry.actor || "Chave não identificada"}</TableCell><TableCell className="whitespace-nowrap text-sm">{entry.action}</TableCell></TableRow>)}</TableBody></Table></div> : null}
              {filteredHistoryRows.length > 0 ? <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p aria-live="polite" className="text-xs text-muted-foreground">Mostrando {historyPageStart + 1}–{Math.min(historyPageStart + HISTORY_PAGE_SIZE, filteredHistoryRows.length)} de {filteredHistoryRows.length} registros</p>{historyPageCount > 1 ? <nav aria-label="Paginação do histórico" className="flex items-center gap-2"><Button type="button" variant="outline" size="sm" onClick={() => setHistoryPage(currentHistoryPage - 1)} disabled={currentHistoryPage <= 1}><ChevronLeftIcon data-icon="inline-start" aria-hidden="true" />Anterior</Button><span className="min-w-24 text-center text-xs text-muted-foreground">Página {currentHistoryPage} de {historyPageCount}</span><Button type="button" variant="outline" size="sm" onClick={() => setHistoryPage(currentHistoryPage + 1)} disabled={currentHistoryPage >= historyPageCount}>Próxima<ChevronRightIcon data-icon="inline-end" aria-hidden="true" /></Button></nav> : null}</div> : null}
            </CardContent>
            </Card>
            <ExportFieldsDialog open={exportOpen} onOpenChange={setExportOpen} title="histórico e auditoria do ServiceNow" fields={historyExportFields} onConfirm={exportHistory} />
          </TabsContent>
        </Tabs>

      <AlertDialog open={isTicketUpdateDialogOpen} onOpenChange={setIsTicketUpdateDialogOpen}>
        <AlertDialogContent className="rounded-2xl border-petrobras-green/15 shadow-[var(--sigac-shadow-hover)]">
          <AlertDialogHeader>
            <AlertDialogTitle>Atualizar status do RITM?</AlertDialogTitle>
            <AlertDialogDescription>O fluxo está com todos os grupos concluídos. Confirme o encerramento do chamado {activeRitm?.ritmNumber}.</AlertDialogDescription>
            <p className="text-xs leading-5 text-muted-foreground">A alteração será enviada ao SIGAC pelo backend. A confirmação só aparece após o serviço aceitar a atualização.</p>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Revisar</AlertDialogCancel>
            <AlertDialogAction disabled={isUpdatingTicket} onClick={() => { setIsTicketUpdateDialogOpen(false); void updateRitmStatus() }}>Atualizar chamado</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  )
}
