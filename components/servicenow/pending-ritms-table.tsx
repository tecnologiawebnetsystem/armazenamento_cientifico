"use client"

import { useMemo, useState } from "react"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, InboxIcon, LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PendingServiceNowRitm } from "@/lib/servicenow"
import { getServiceNowStatusClasses } from "@/components/servicenow/status-colors"

type PendingRitmsTableProps = {
  requests: PendingServiceNowRitm[]
  page: number
  hasNext: boolean
  onPageChange: (page: number) => void
  statusFilter: string
  onStatusChange: (status: string) => void
  isRefreshing: boolean
  error?: string
  manualRequests?: PendingServiceNowRitm[] | null
  onSelectRequest?: (request: PendingServiceNowRitm) => void
}

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function hasRitmNumber(request: PendingServiceNowRitm) {
  const value = request.IDENTIFICADOR_PAI
  return value !== null && value !== undefined && String(value).trim() !== ""
}

function getRequestFingerprint(request: PendingServiceNowRitm) {
  const serializedRequest = JSON.stringify(request)
  let hash = 2166136261
  for (let index = 0; index < serializedRequest.length; index += 1) {
    hash = Math.imul(hash ^ serializedRequest.charCodeAt(index), 16777619)
  }
  return (hash >>> 0).toString(36)
}

function formatRequestDate(value: unknown) {
  const text = displayValue(value)
  if (text === "—") return text
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date)
}

type FormField = {
  key: string
  label: string
  display: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function formatFormValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    return String(value)
  }
}

function parseFormFields(value: unknown): FormField[] {
  let parsedValue = value
  for (let depth = 0; depth < 3 && typeof parsedValue === "string"; depth += 1) {
    try {
      parsedValue = JSON.parse(parsedValue)
    } catch {
      return []
    }
  }

  const fields: FormField[] = []
  const visited = new WeakSet<object>()

  function collectFields(item: unknown) {
    if (typeof item === "string") {
      try {
        collectFields(JSON.parse(item))
      } catch {
        return
      }
      return
    }
    if (Array.isArray(item)) {
      item.forEach(collectFields)
      return
    }
    if (!isRecord(item) || visited.has(item)) return
    visited.add(item)

    const properties = Object.fromEntries(Object.entries(item).map(([key, fieldValue]) => [key.toLocaleLowerCase("en-US"), fieldValue]))
    if (Object.hasOwn(properties, "label") && Object.hasOwn(properties, "display")) {
      const label = properties.label
      if (label !== null && label !== undefined && String(label).trim() !== "") {
        fields.push({
          key: `${fields.length}-${String(label)}`,
          label: String(label).trim(),
          display: formatFormValue(properties.display),
        })
      }
      return
    }

    Object.values(item).forEach(collectFields)
  }

  collectFields(parsedValue)
  return fields
}

const pendingRitmStatuses = [
  { value: "Canceled", label: "Cancelado" },
  { value: "Closed Complete", label: "Concluído" },
  { value: "Closed Incomplete", label: "Encerrado (incompleto)" },
  { value: "Closed Skipped", label: "Encerrado (ignorado)" },
  { value: "Open", label: "Aberto" },
  { value: "Pending", label: "Pendente" },
  { value: "Work in Progress", label: "Em andamento" },
] as const
const pendingRitmColumnLabels = ["RITMs", "Status", "Solicitação", "Operacional", "Dt. Atualização", "Dt. Registro"] as const
const pendingRitmColumnWidths = ["w-[14%]", "w-[16%]", "w-[18%]", "w-[19%]", "w-[16.5%]", "w-[16.5%]"] as const
const pendingRitmSkeletonRows = ["ritm-loading-row-a", "ritm-loading-row-b", "ritm-loading-row-c", "ritm-loading-row-d", "ritm-loading-row-e", "ritm-loading-row-f"] as const
const pendingRitmSkeletonWidths = [
  ["w-24", "w-16", "w-44", "w-40", "w-24", "w-24"],
  ["w-24", "w-16", "w-40", "w-44", "w-24", "w-24"],
  ["w-24", "w-16", "w-44", "w-36", "w-24", "w-24"],
] as const

function PendingRitmsSkeletonTable() {
  return (
    <div aria-busy="true" className="min-w-0 overflow-x-auto rounded-xl border border-petrobras-green/10">
      <Table aria-hidden="true" className="w-full min-w-[70rem] table-fixed [&_th]:h-10 [&_th]:px-2 [&_th]:py-2 [&_th]:text-xs [&_td]:px-2 [&_td]:py-2.5">
        <TableHeader>
          <TableRow className="bg-petrobras-blue/5 hover:bg-petrobras-blue/5">
            {pendingRitmColumnLabels.map((label, index) => <TableHead key={label} className={pendingRitmColumnWidths[index]}>{label}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {pendingRitmSkeletonRows.map((rowKey, rowIndex) => (
            <TableRow key={rowKey} className="odd:bg-background even:bg-petrobras-green/5">
              {pendingRitmColumnLabels.map((label, columnIndex) => (
                <TableCell key={label}>
                  <Skeleton className={`h-4 ${pendingRitmSkeletonWidths[rowIndex % pendingRitmSkeletonWidths.length][columnIndex]}`} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function PendingRitmsTable({ requests, manualRequests = null, page, hasNext, onPageChange, statusFilter, onStatusChange, onSelectRequest, isRefreshing, error }: PendingRitmsTableProps) {
  const [filter, setFilter] = useState("")
  const [requestTabs, setRequestTabs] = useState<{ id: string; request: PendingServiceNowRitm }[]>([])
  const [activeRequestTabId, setActiveRequestTabId] = useState("")
  const selectedRequest = requestTabs.find((tab) => tab.id === activeRequestTabId)?.request ?? null
  const requestsWithRitmNumber = useMemo(() => requests.filter(hasRitmNumber), [requests])
  const filteredRequests = useMemo(() => {
    const normalizedFilter = filter.trim().toLocaleLowerCase("pt-BR")
    const normalizedStatusFilter = statusFilter.toLocaleLowerCase("en-US")
    return requestsWithRitmNumber.filter((request) => {
      const matchesStatus = statusFilter === "todos" || displayValue(request.Status).trim().toLocaleLowerCase("en-US") === normalizedStatusFilter
      const matchesText = !normalizedFilter || [
        request.IDENTIFICADOR_PAI,
        request.Status,
        request.Atendente,
        request.cat_operacional_n2,
        request.cat_operacional_n3,
      ].some((value) => displayValue(value).toLocaleLowerCase("pt-BR").includes(normalizedFilter))
      return matchesStatus && matchesText
    })
  }, [filter, requestsWithRitmNumber, statusFilter])
  const filteredManualRequests = useMemo(() => {
    if (!manualRequests) return []
    const normalizedFilter = filter.trim().toLocaleLowerCase("pt-BR")
    const normalizedStatusFilter = statusFilter.toLocaleLowerCase("en-US")
    return manualRequests.filter((request) => {
      if (!hasRitmNumber(request)) return false
      const matchesStatus = statusFilter === "todos" || displayValue(request.Status).trim().toLocaleLowerCase("en-US") === normalizedStatusFilter
      const matchesText = !normalizedFilter || displayValue(request.IDENTIFICADOR_PAI).toLocaleLowerCase("pt-BR").includes(normalizedFilter)
      return matchesStatus && matchesText
    })
  }, [filter, manualRequests, statusFilter])
  const visibleRequests = useMemo(
    () => [...filteredManualRequests, ...filteredRequests],
    [filteredManualRequests, filteredRequests],
  )
  const selectedFormFields = useMemo(() => parseFormFields(selectedRequest?.dados_formulario), [selectedRequest])
  const isInitialLoading = isRefreshing && requests.length === 0 && manualRequests === null
  const rowKeyOccurrences = new Map<string, number>()

  function selectRequest(request: PendingServiceNowRitm) {
    const id = `${displayValue(request.IDENTIFICADOR_PAI)}-${getRequestFingerprint(request)}`
    setRequestTabs((current) => current.some((tab) => tab.id === id) ? current : [...current, { id, request }])
    setActiveRequestTabId(id)
    onSelectRequest?.(request)
  }

  function closeRequestTab(id: string) {
    const index = requestTabs.findIndex((tab) => tab.id === id)
    const next = requestTabs.filter((tab) => tab.id !== id)
    setRequestTabs(next)
    if (activeRequestTabId === id) setActiveRequestTabId(next[Math.max(0, index - 1)]?.id ?? "")
  }

  function changeStatusFilter(status: string) {
    onStatusChange(status)
  }

  return (
    <Card className="overflow-hidden rounded-2xl border-petrobras-green/15 py-0 shadow-[var(--sigac-shadow-surface)]">
      <CardHeader className="flex flex-col gap-3 border-b border-petrobras-blue/10 bg-petrobras-blue/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="flex shrink-0 items-center gap-2 text-sm">
          <InboxIcon aria-hidden="true" className="size-4 text-petrobras-blue" />
          Consulta de RITMs
        </CardTitle>
        {requestTabs.length > 0 ? <div role="tablist" aria-label="RITMs abertos" className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {requestTabs.map((tab) => {
            const label = displayValue(tab.request.IDENTIFICADOR_PAI).trim().toUpperCase()
            const isActive = tab.id === activeRequestTabId
            return <div key={tab.id} role="presentation" className={`flex shrink-0 items-center rounded-lg border ${isActive ? "border-primary bg-primary shadow-sm" : "border-border/70 bg-background/70"}`}>
              <button type="button" role="tab" aria-selected={isActive} onClick={() => setActiveRequestTabId(tab.id)} className={`rounded-l-lg px-3 py-2 text-xs font-semibold ${isActive ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Fechar aba ${label}`} onClick={() => closeRequestTab(tab.id)} className={`mr-1 size-6 rounded-md ${isActive ? "text-primary-foreground/75 hover:bg-primary-foreground/10 hover:text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}><XIcon aria-hidden="true" className="size-3.5" /></Button>
            </div>
          })}
        </div> : null}
      </CardHeader>
      {selectedRequest ? <section aria-label={`Dados do formulário de ${displayValue(selectedRequest.IDENTIFICADOR_PAI)}`} className="flex flex-col gap-3 border-b border-border/70 px-3 py-4 sm:px-4">
        <div>
          <h3 className="text-sm font-semibold tracking-tight">Dados do formulário · {displayValue(selectedRequest.IDENTIFICADOR_PAI)}</h3>
          <p className="mt-1 text-xs text-muted-foreground">Campos e valores disponíveis nesta solicitação.</p>
        </div>
        {selectedFormFields.length > 0 ? <div className="overflow-hidden rounded-xl border border-petrobras-green/15 bg-background shadow-sm">
          <Table className="table-fixed text-xs [&_th]:h-11 [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-xs [&_td]:px-4 [&_td]:py-3 [&_td]:whitespace-normal [&_td]:text-xs">
            <TableCaption className="sr-only">Campos do formulário do RITM {displayValue(selectedRequest.IDENTIFICADOR_PAI)}.</TableCaption>
            <TableHeader><TableRow className="bg-petrobras-blue/5 hover:bg-petrobras-blue/5"><TableHead className="w-1/3">Tipo</TableHead><TableHead>Valor</TableHead></TableRow></TableHeader>
            <TableBody>{selectedFormFields.map((field) => <TableRow key={field.key} className="odd:bg-background even:bg-petrobras-green/5 hover:bg-petrobras-yellow/10"><TableCell className="align-top break-words font-semibold text-foreground">{field.label}</TableCell><TableCell className="align-top whitespace-pre-wrap break-words leading-relaxed text-muted-foreground">{field.display}</TableCell></TableRow>)}</TableBody>
          </Table>
        </div> : <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">Nenhum campo de formulário disponível para este RITM.</p>}
      </section> : null}
      <CardContent className="flex flex-col gap-3 p-3 sm:p-4">
        {error ? <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-start">
          <div className="flex w-full flex-col gap-2 sm:w-80">
            <label htmlFor="pending-ritm-filter" className="text-xs font-medium">{manualRequests !== null ? "Filtrar por RITM" : "Filtrar nesta página"}</label>
            <div className="relative">
              <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="pending-ritm-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={manualRequests !== null ? "Número do RITM" : "RITM"} className="h-9 rounded-lg border-petrobras-green/20 bg-background pl-9 text-sm shadow-sm focus-visible:border-petrobras-green focus-visible:ring-petrobras-green/20" />
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-56">
            <label htmlFor="pending-ritm-status" className="text-xs font-medium">Status</label>
            <Select value={statusFilter} onValueChange={(value) => changeStatusFilter(value ?? "todos")}>
              <SelectTrigger id="pending-ritm-status" className="h-9 w-full rounded-lg border-petrobras-green/20 bg-background shadow-sm focus-visible:border-petrobras-green focus-visible:ring-petrobras-green/20">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os status</SelectItem>
                {pendingRitmStatuses.map((status) => <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Badge variant="secondary" className={isInitialLoading ? "w-fit gap-1.5" : "w-fit"} aria-live="polite">
            {isInitialLoading ? <><LoaderCircleIcon aria-hidden="true" className="size-3.5 animate-spin" />Carregando RITMs...</> : manualRequests !== null ? <>{visibleRequests.length} registro{visibleRequests.length === 1 ? "" : "s"} encontrado{visibleRequests.length === 1 ? "" : "s"}</> : <>{visibleRequests.length} registro{visibleRequests.length === 1 ? "" : "s"} nesta página · até 15</>}
          </Badge>
        </div>

        {isRefreshing && requests.length > 0 && manualRequests === null ? (
          <p role="status" className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderCircleIcon aria-hidden="true" className="size-3.5 animate-spin text-primary" />
            Atualizando a fila de RITMs...
          </p>
        ) : null}

        {isInitialLoading ? (
          <PendingRitmsSkeletonTable />
        ) : visibleRequests.length === 0 ? (
          <Empty className="min-h-48 rounded-xl border border-dashed border-border/70">
            <EmptyHeader>
              <EmptyMedia variant="icon"><InboxIcon aria-hidden="true" /></EmptyMedia>
              <EmptyTitle>Nenhum RITM encontrado</EmptyTitle>
              <EmptyDescription>{manualRequests !== null ? filter || statusFilter !== "todos" ? "Nenhum registro da consulta manual corresponde aos filtros selecionados." : "A consulta manual não retornou registros para este RITM." : filter || statusFilter !== "todos" ? "Nenhum RITM desta página corresponde aos filtros selecionados." : "Não há RITMs nesta página."}</EmptyDescription>
            </EmptyHeader>
            {filter || statusFilter !== "todos" ? <Button variant="outline" size="sm" onClick={() => { setFilter(""); changeStatusFilter("todos") }}>Limpar filtros</Button> : null}
          </Empty>
        ) : (
          <div className="min-w-0 overflow-x-auto rounded-xl border border-petrobras-green/10">
            <Table className="w-full min-w-[70rem] table-fixed [&_th]:h-10 [&_th]:px-2 [&_th]:py-2 [&_th]:text-xs [&_td]:px-2 [&_td]:py-2.5 [&_td]:text-xs">
              <TableCaption className="sr-only">RITMs dos status selecionados e todos os resultados da busca manual. Selecione uma linha para consultar os campos do formulário.</TableCaption>
              <TableHeader>
                <TableRow className="bg-petrobras-blue/5 hover:bg-petrobras-blue/5">
                  <TableHead className={pendingRitmColumnWidths[0]}>RITMs</TableHead>
                  <TableHead className={pendingRitmColumnWidths[1]}>Status</TableHead>
                  <TableHead className={pendingRitmColumnWidths[2]}>Solicitação</TableHead>
                  <TableHead className={pendingRitmColumnWidths[3]}>Operacional</TableHead>
                  <TableHead className={pendingRitmColumnWidths[4]}>Dt. Atualização</TableHead>
                  <TableHead className={pendingRitmColumnWidths[5]}>Dt. Registro</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRequests.map((request) => {
                  const ritmNumber = displayValue(request.IDENTIFICADOR_PAI)
                  const baseRowKey = `${ritmNumber}-${getRequestFingerprint(request)}`
                  const occurrence = rowKeyOccurrences.get(baseRowKey) ?? 0
                  rowKeyOccurrences.set(baseRowKey, occurrence + 1)
                  const isSelected = selectedRequest === request
                  return (
                    <TableRow key={`${baseRowKey}-${occurrence}`} tabIndex={0} aria-selected={isSelected} onClick={() => selectRequest(request)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectRequest(request) } }} className="cursor-pointer transition-colors odd:bg-background even:bg-petrobras-green/5 hover:bg-petrobras-yellow/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary data-[state=selected]:bg-primary/10" data-state={isSelected ? "selected" : undefined}>
                      <TableCell className="font-mono font-semibold">{ritmNumber}</TableCell>
                      <TableCell><Badge variant="outline" title={displayValue(request.Status)} className={`${getServiceNowStatusClasses(displayValue(request.Status))} min-w-0 max-w-full h-auto min-h-5 whitespace-normal break-words text-center leading-tight`}>{displayValue(request.Status)}</Badge></TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.cat_operacional_n2)}>{displayValue(request.cat_operacional_n2)}</TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.cat_operacional_n3)}>{displayValue(request.cat_operacional_n3)}</TableCell>
                      <TableCell className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5" />{formatRequestDate(request.data_atualizacao)}</span></TableCell>
                      <TableCell className="whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5" />{formatRequestDate(request.data_registro)}</span></TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground" aria-live="polite">{manualRequests !== null ? `${visibleRequests.length} registro${visibleRequests.length === 1 ? "" : "s"} retornado${visibleRequests.length === 1 ? "" : "s"} na consulta manual` : `Página ${page} · exibindo no máximo 15 RITMs`}</p>
          <nav aria-label="Paginação dos RITMs" className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1 || isRefreshing}>
              <ChevronLeftIcon data-icon="inline-start" />Anterior
            </Button>
            <Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={!hasNext || isRefreshing}>
              Próxima<ChevronRightIcon data-icon="inline-end" />
            </Button>
          </nav>
        </div>

      </CardContent>
    </Card>
  )
}
