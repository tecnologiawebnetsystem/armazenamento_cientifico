"use client"

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import useSWR from "swr"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, FolderPlusIcon, InboxIcon, LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PendingServiceNowRitm, ServiceNowGateway } from "@/lib/servicenow"
import { getServiceNowStatusClasses, getServiceNowStatusTextClass } from "@/components/servicenow/status-colors"
import { RitmPresence } from "@/components/servicenow/ritm-presence"
import { ProjectCreationWindow } from "@/components/servicenow/project-creation-window"
import { getRitmColorTheme } from "@/components/servicenow/ritm-color-theme"
import { useSession } from "@/hooks/use-session"

type SavedRitmTab = { id: string; ritmNumber: string }
type SavedRitmTabState = { tabs: SavedRitmTab[]; activeId: string }
type RequestTab = { id: string; request: PendingServiceNowRitm }
type ProjectCreationWindowState = {
  ritmNumber: string
  initialSnowNumber: string
  initialParentFolder: string
  initialResponsibleId: string
  minimized: boolean
}

const ritmTabsStorageKey = "sigac:servicenow:open-ritm-tabs:v1"

function subscribeToRitmTabStorage() {
  return () => undefined
}

function getRitmTabStorageSnapshot() {
  return window.sessionStorage.getItem(ritmTabsStorageKey) ?? ""
}

function parseSavedRitmTabs(raw: string): SavedRitmTabState | null {
  if (raw === "pending") return null
  if (!raw) return { tabs: [], activeId: "" }
  try {
    const parsed = JSON.parse(raw) as { tabs?: unknown; activeId?: unknown }
    const tabs = Array.isArray(parsed.tabs) ? parsed.tabs.filter((tab): tab is SavedRitmTab =>
      tab !== null && typeof tab === "object" && "id" in tab && typeof tab.id === "string" && tab.id.length <= 200 &&
      "ritmNumber" in tab && typeof tab.ritmNumber === "string" && /^RITM\d{5,}$/i.test(tab.ritmNumber),
    ) : []
    return { tabs, activeId: typeof parsed.activeId === "string" ? parsed.activeId : "" }
  } catch {
    return { tabs: [], activeId: "" }
  }
}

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
  gateway: ServiceNowGateway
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

function normalizeFormFieldKey(key: string) {
  return key.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "")
}

function isScientificAreaRequest(request: PendingServiceNowRitm) {
  const categoryValue = request.cat_operacional_n3
  const category = typeof categoryValue === "string"
    ? categoryValue
    : isRecord(categoryValue)
      ? [categoryValue.display_value, categoryValue.displayValue, categoryValue.display, categoryValue.value].find((value): value is string => typeof value === "string") ?? ""
      : ""
  const normalizedCategory = category
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR")

  return normalizedCategory === "solicitacao area cientifica"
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

function getFormFieldValue(value: unknown, fieldName: string) {
  let parsedValue = value
  for (let depth = 0; depth < 3 && typeof parsedValue === "string"; depth += 1) {
    try {
      parsedValue = JSON.parse(parsedValue)
    } catch {
      return ""
    }
  }

  const targetKey = normalizeFormFieldKey(fieldName)
  const visited = new WeakSet<object>()

  function displayText(candidate: unknown): string {
    if (typeof candidate === "string" || typeof candidate === "number") return String(candidate).trim()
    if (!isRecord(candidate)) return ""
    const properties = Object.fromEntries(Object.entries(candidate).map(([key, item]) => [normalizeFormFieldKey(key), item]))
    for (const key of ["displayvalue", "display", "value", "rawvalue", "text"]) {
      const text = displayText(properties[key])
      if (text) return text
    }
    return ""
  }

  function find(item: unknown): string {
    if (typeof item === "string") {
      try {
        return find(JSON.parse(item))
      } catch {
        return ""
      }
    }
    if (Array.isArray(item)) {
      for (const entry of item) {
        const result = find(entry)
        if (result) return result
      }
      return ""
    }
    if (!isRecord(item) || visited.has(item)) return ""
    visited.add(item)

    const properties = Object.fromEntries(Object.entries(item).map(([key, entry]) => [normalizeFormFieldKey(key), entry]))
    if (Object.hasOwn(properties, targetKey)) {
      const directValue = displayText(properties[targetKey])
      if (directValue) return directValue
    }
    const fieldIdentifier = ["name", "key", "field", "fieldname", "variablename", "variable", "element", "label"].find(
      (key) => typeof properties[key] === "string" && normalizeFormFieldKey(properties[key] as string) === targetKey,
    )
    if (fieldIdentifier) {
      const fieldValue = displayText(properties.displayvalue ?? properties.display ?? properties.value ?? properties.rawvalue)
      if (fieldValue) return fieldValue
    }
    for (const entry of Object.values(item)) {
      const result = find(entry)
      if (result) return result
    }
    return ""
  }

  return find(parsedValue)
}

function getDfsParentFolder(fields: FormField[]) {
  const dfsFields = fields.filter((field) => {
    const value = field.display.trim()
    const isYesNoAnswer = /^(?:yes|no|sim|não|nao|true|false)$/i.test(value)
    return /caminho\s+dfs/i.test(field.label) && value !== "—" && !isYesNoAnswer
  })
  const pathField = dfsFields.find((field) => /por favor,?\s+forne[cç]a|inform(?:e|ar)|indique/i.test(field.label))
    ?? dfsFields.find((field) => !/[?¿]$/.test(field.label.trim()) && !/\bpossui[r]?\b/i.test(field.label))
  return pathField?.display.trim() ?? ""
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
const pendingRitmColumnWidths = ["w-[12%]", "w-[17%]", "w-[24%]", "w-[21%]", "w-[13%]", "w-[13%]"] as const
const pendingRitmSkeletonRows = ["ritm-loading-row-a", "ritm-loading-row-b", "ritm-loading-row-c", "ritm-loading-row-d", "ritm-loading-row-e", "ritm-loading-row-f"] as const
const pendingRitmSkeletonWidths = [
  ["w-24", "w-16", "w-44", "w-40", "w-24", "w-24"],
  ["w-24", "w-16", "w-40", "w-44", "w-24", "w-24"],
  ["w-24", "w-16", "w-44", "w-36", "w-24", "w-24"],
] as const

function PendingRitmsSkeletonTable() {
  return (
    <div aria-busy="true" className="min-w-0 overflow-hidden rounded-xl border border-petrobras-green/10">
      <Table aria-hidden="true" className="w-full table-fixed [&_th]:h-10 [&_th]:px-2 [&_th]:py-2 [&_th]:text-xs [&_td]:px-2 [&_td]:py-2.5">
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

export function PendingRitmsTable({ requests, manualRequests = null, page, hasNext, onPageChange, statusFilter, onStatusChange, onSelectRequest, isRefreshing, error, gateway }: PendingRitmsTableProps) {
  const { user } = useSession()
  const canCreateProject = Boolean(user?.permissions?.includes("projeto.criar"))
  const [projectCreationWindows, setProjectCreationWindows] = useState<ProjectCreationWindowState[]>([])
  const [filter, setFilter] = useState("")

  function openProjectCreation(ritmNumber: string, parentFolder: string, responsibleId: string) {
    const normalizedRitmNumber = ritmNumber.trim().toUpperCase()
    if (!normalizedRitmNumber || normalizedRitmNumber === "—") return
    setProjectCreationWindows((current) => {
      const existingWindow = current.find((item) => item.ritmNumber === normalizedRitmNumber)
      if (!existingWindow) return [...current, {
        ritmNumber: normalizedRitmNumber,
        initialSnowNumber: normalizedRitmNumber,
        initialParentFolder: parentFolder,
        initialResponsibleId: responsibleId,
        minimized: false,
      }]
      return [
        ...current.filter((item) => item.ritmNumber !== normalizedRitmNumber),
        { ...existingWindow, minimized: false },
      ]
    })
  }

  function updateProjectCreationWindow(ritmNumber: string, minimized: boolean) {
    setProjectCreationWindows((current) => current.map((item) =>
      item.ritmNumber === ritmNumber ? { ...item, minimized } : item,
    ))
  }

  function closeProjectCreation(ritmNumber: string) {
    setProjectCreationWindows((current) => current.filter((item) => item.ritmNumber !== ritmNumber))
  }

  const [requestTabsOverride, setRequestTabsOverride] = useState<RequestTab[] | null>(null)
  const [activeRequestTabOverride, setActiveRequestTabOverride] = useState<string | null>(null)
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null)
  const storedTabsRaw = useSyncExternalStore(subscribeToRitmTabStorage, getRitmTabStorageSnapshot, () => "pending")
  const storedTabState = useMemo(() => parseSavedRitmTabs(storedTabsRaw), [storedTabsRaw])
  const { data: restoredRequests, error: restorationError } = useSWR<RequestTab[]>(
    storedTabState?.tabs.length ? ["servicenow", "restore-ritm-tabs", ...storedTabState.tabs.map((tab) => tab.id)] : null,
    async () => {
      if (!storedTabState) return []
      const requestsByNumber = new Map<string, Promise<PendingServiceNowRitm[]>>()
      return Promise.all(storedTabState.tabs.map(async (savedTab) => {
        if (!requestsByNumber.has(savedTab.ritmNumber)) requestsByNumber.set(savedTab.ritmNumber, gateway.findRitm(savedTab.ritmNumber))
        const matches = await requestsByNumber.get(savedTab.ritmNumber)!.catch(() => [])
        const request = matches.find((item) => `${displayValue(item.IDENTIFICADOR_PAI)}-${getRequestFingerprint(item)}` === savedTab.id) ?? matches[0]
        return request ? { id: savedTab.id, request } : null
      })).then((items) => items.filter((item): item is RequestTab => item !== null))
    },
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const requestTabs = useMemo(() => requestTabsOverride ?? restoredRequests ?? [], [requestTabsOverride, restoredRequests])
  const activeRequestTabId = activeRequestTabOverride ?? (requestTabs.some((tab) => tab.id === storedTabState?.activeId) ? storedTabState?.activeId ?? "" : requestTabs[0]?.id ?? "")
  const isRestorationComplete = storedTabState !== null && (storedTabState.tabs.length === 0 || restoredRequests !== undefined || restorationError !== undefined)
  const isRestoringTabs = Boolean(storedTabState?.tabs.length && restoredRequests === undefined && !restorationError)
  const selectedRequest = requestTabs.find((tab) => tab.id === activeRequestTabId)?.request ?? null

  function setRequestTabs(update: RequestTab[] | ((current: RequestTab[]) => RequestTab[])) {
    setRequestTabsOverride((current) => typeof update === "function" ? update(current ?? requestTabs) : update)
  }

  function setActiveRequestTabId(id: string) {
    setActiveRequestTabOverride(id)
  }

  useEffect(() => {
    if (!isRestorationComplete || (restorationError && requestTabsOverride === null)) return
    try {
      sessionStorage.setItem(ritmTabsStorageKey, JSON.stringify({
        tabs: requestTabs.map((tab) => ({ id: tab.id, ritmNumber: displayValue(tab.request.IDENTIFICADOR_PAI).trim().toUpperCase() })),
        activeId: activeRequestTabId,
      }))
    } catch {
      return
    }
  }, [activeRequestTabId, isRestorationComplete, requestTabs, requestTabsOverride, restorationError])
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
    if (isRestoringTabs) return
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

  function closeOtherTabs(id: string) {
    setRequestTabs((current) => current.filter((tab) => tab.id === id))
    setActiveRequestTabId(id)
  }

  function closeAllTabs() {
    setRequestTabs([])
    setActiveRequestTabId("")
  }

  function moveRequestTab(sourceId: string, targetId: string) {
    setRequestTabs((current) => {
      const sourceIndex = current.findIndex((tab) => tab.id === sourceId)
      const targetIndex = current.findIndex((tab) => tab.id === targetId)
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return current
      const next = [...current]
      const [movedTab] = next.splice(sourceIndex, 1)
      next.splice(targetIndex, 0, movedTab)
      return next
    })
  }

  function moveTabByKeyboard(id: string, offset: -1 | 1) {
    const index = requestTabs.findIndex((tab) => tab.id === id)
    const target = requestTabs[index + offset]
    if (target) moveRequestTab(id, target.id)
  }

  function getTabStatusLabel(status: string) {
    return pendingRitmStatuses.find((item) => item.value.toLocaleLowerCase("en-US") === status.toLocaleLowerCase("en-US"))?.label ?? status
  }

  function changeStatusFilter(status: string) {
    onStatusChange(status)
  }

  return (
    <Card className="overflow-hidden rounded-2xl border-petrobras-fluorescent-green/10 bg-petrobras-fluorescent-green/5 py-0 shadow-[var(--sigac-shadow-surface)]">
      <CardHeader className="flex flex-col items-start gap-3 border-b border-petrobras-fluorescent-green/10 bg-petrobras-fluorescent-green/10 px-4 py-3">
        <CardTitle className="flex shrink-0 items-center gap-2 text-sm">
          <InboxIcon aria-hidden="true" className="size-4 text-primary" />
          Consulta de RITMs
        </CardTitle>
        {isRestoringTabs ? <span role="status" className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground"><LoaderCircleIcon aria-hidden="true" className="size-3.5 animate-spin" /> Restaurando abas abertas</span> : null}
        {requestTabs.length > 0 ? <div className="flex w-full min-w-0 flex-col items-start gap-2">
          <div className="flex max-w-full items-center gap-1 overflow-x-auto">
            <div role="tablist" aria-label="RITMs abertos" className="flex shrink-0 items-center gap-1">
              <span id="ritm-tabs-hint" className="sr-only">Arraste para reordenar. Ou use Alt e as setas esquerda e direita com uma aba selecionada.</span>
              {requestTabs.map((tab) => {
                const label = displayValue(tab.request.IDENTIFICADOR_PAI).trim().toUpperCase()
                const rawStatus = displayValue(tab.request.Status)
                const statusLabel = getTabStatusLabel(rawStatus)
                const isActive = tab.id === activeRequestTabId
                const colorTheme = getRitmColorTheme(label)
                return <div key={tab.id} role="presentation" draggable onDragStart={() => setDraggedTabId(tab.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggedTabId) moveRequestTab(draggedTabId, tab.id); setDraggedTabId(null) }} onDragEnd={() => setDraggedTabId(null)} className={`flex shrink-0 items-center rounded-lg border shadow-sm ${isActive ? colorTheme.activeTab : colorTheme.inactiveTab} ${draggedTabId === tab.id ? "opacity-50" : ""}`}>
                  <button type="button" role="tab" aria-selected={isActive} aria-describedby="ritm-tabs-hint" aria-label={`${label}, status ${statusLabel}. Use Alt e as setas para reordenar.`} onKeyDown={(event) => { if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); moveTabByKeyboard(tab.id, -1) } else if (event.altKey && event.key === "ArrowRight") { event.preventDefault(); moveTabByKeyboard(tab.id, 1) } }} onClick={() => setActiveRequestTabId(tab.id)} className={`flex items-center gap-2 rounded-l-lg px-3 py-2 text-xs font-semibold ${isActive ? "text-primary-foreground" : "opacity-80 hover:opacity-100"}`}>
                    <span>{label}</span>
                    <span title={`Status: ${statusLabel}`} aria-hidden="true" className={`size-2.5 shrink-0 rounded-full border ${getServiceNowStatusClasses(statusLabel)}`} />
                  </button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Fechar aba ${label}`} onClick={() => closeRequestTab(tab.id)} className={`mr-1 size-6 rounded-md ${isActive ? "text-primary-foreground/75 hover:bg-primary-foreground/10 hover:text-primary-foreground" : "opacity-80 hover:opacity-100"}`}><XIcon aria-hidden="true" className="size-3.5" /></Button>
                </div>
              })}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {requestTabs.length > 1 ? <Button type="button" variant="ghost" size="sm" onClick={() => closeOtherTabs(activeRequestTabId)} className="h-7 px-2 text-xs">Fechar outras</Button> : null}
            <Button type="button" variant="ghost" size="sm" onClick={closeAllTabs} className="h-7 px-2 text-xs">Fechar todas</Button>
          </div>
        </div> : null}
      </CardHeader>
      {selectedRequest ? <section aria-label={`Dados do formulário de ${displayValue(selectedRequest.IDENTIFICADOR_PAI)}`} className="flex flex-col gap-3 border-b border-border/70 px-3 py-4 sm:px-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Dados do formulário · {displayValue(selectedRequest.IDENTIFICADOR_PAI)}</h3>
            <p className="mt-1 text-xs text-muted-foreground">Campos e valores disponíveis nesta solicitação.</p>
            <RitmPresence
              key={displayValue(selectedRequest.IDENTIFICADOR_PAI).trim().toUpperCase()}
              ritmNumber={displayValue(selectedRequest.IDENTIFICADOR_PAI).trim().toUpperCase()}
            />
          </div>
          {canCreateProject && isScientificAreaRequest(selectedRequest) ? <Button type="button" onClick={() => openProjectCreation(displayValue(selectedRequest.IDENTIFICADOR_PAI), getDfsParentFolder(selectedFormFields), getFormFieldValue(selectedRequest.dados_formulario, "chave_cliente"))} className="shrink-0 gap-2 bg-petrobras-green text-primary-foreground shadow-sm hover:bg-petrobras-green/90"><FolderPlusIcon data-icon="inline-start" />Nova Área de Rede</Button> : null}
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
          <div className="min-w-0 overflow-hidden rounded-xl border border-petrobras-green/10">
            <Table className="w-full table-fixed [&_th]:h-10 [&_th]:px-2 [&_th]:py-2 [&_th]:text-xs [&_td]:px-2 [&_td]:py-2.5 [&_td]:text-xs">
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
                      <TableCell><Badge variant="outline" title={displayValue(request.Status)} className={`${getServiceNowStatusTextClass(displayValue(request.Status))} min-w-0 max-w-full h-auto min-h-5 whitespace-normal break-words text-center leading-tight`}>{displayValue(request.Status)}</Badge></TableCell>
                      <TableCell className="whitespace-normal break-words" title={displayValue(request.cat_operacional_n2)}>{displayValue(request.cat_operacional_n2)}</TableCell>
                      <TableCell className="whitespace-normal break-words" title={displayValue(request.cat_operacional_n3)}>{displayValue(request.cat_operacional_n3)}</TableCell>
                      <TableCell className="whitespace-normal"><span className="inline-flex flex-wrap items-center gap-1.5 text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5 shrink-0" />{formatRequestDate(request.data_atualizacao)}</span></TableCell>
                      <TableCell className="whitespace-normal"><span className="inline-flex flex-wrap items-center gap-1.5 text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5 shrink-0" />{formatRequestDate(request.data_registro)}</span></TableCell>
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
      {user ? projectCreationWindows.map((projectWindow, index) => (
        <ProjectCreationWindow
          key={projectWindow.ritmNumber}
          ritmNumber={projectWindow.ritmNumber}
          initialSnowNumber={projectWindow.initialSnowNumber}
  initialParentFolder={projectWindow.initialParentFolder}
  initialResponsibleId={projectWindow.initialResponsibleId}
  idPrefix={`project-${projectWindow.ritmNumber.toLowerCase()}`}
          currentUser={user}
          windowIndex={index}
          minimizedIndex={projectWindow.minimized ? projectCreationWindows.filter((item) => item.minimized).findIndex((item) => item.ritmNumber === projectWindow.ritmNumber) : -1}
          isMinimized={projectWindow.minimized}
          onMinimize={() => updateProjectCreationWindow(projectWindow.ritmNumber, true)}
          onRestore={() => updateProjectCreationWindow(projectWindow.ritmNumber, false)}
          onClose={() => closeProjectCreation(projectWindow.ritmNumber)}
        />
      )) : null}
    </Card>
  )
}
