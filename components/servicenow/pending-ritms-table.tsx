"use client"

import { useMemo, useState } from "react"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, InboxIcon, SearchIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PendingServiceNowRitm } from "@/lib/servicenow"

type PendingRitmsTableProps = {
  requests: PendingServiceNowRitm[]
  page: number
  hasNext: boolean
  onPageChange: (page: number) => void
  isRefreshing: boolean
  error?: string
  manualRequest?: PendingServiceNowRitm | null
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

function prettyJson(value: unknown) {
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2)
    } catch {
      return value
    }
  }
  try {
    return JSON.stringify(value, null, 2) ?? "Sem conteúdo disponível."
  } catch {
    return String(value)
  }
}

export function PendingRitmsTable({ requests, manualRequest, page, hasNext, onPageChange, onSelectRequest, isRefreshing, error }: PendingRitmsTableProps) {
  const [filter, setFilter] = useState("")
  const [selectedRequest, setSelectedRequest] = useState<PendingServiceNowRitm | null>(null)
  const requestsWithRitmNumber = useMemo(() => requests.filter(hasRitmNumber), [requests])
  const filteredRequests = useMemo(() => {
    const normalizedFilter = filter.trim().toLocaleLowerCase("pt-BR")
    if (!normalizedFilter) return requestsWithRitmNumber
    return requestsWithRitmNumber.filter((request) => [
      request.IDENTIFICADOR_PAI,
      request.Status,
      request.Atendente,
      request.cat_operacional_n2,
      request.cat_operacional_n3,
      request.mesa_atendimento,
    ].some((value) => displayValue(value).toLocaleLowerCase("pt-BR").includes(normalizedFilter)))
  }, [filter, requestsWithRitmNumber])
  const filteredManualRequest = useMemo(() => {
    if (!manualRequest || !hasRitmNumber(manualRequest)) return null
    const normalizedFilter = filter.trim().toLocaleLowerCase("pt-BR")
    if (!normalizedFilter) return manualRequest
    return [manualRequest.IDENTIFICADOR_PAI, manualRequest.Status, manualRequest.Atendente, manualRequest.cat_operacional_n2, manualRequest.cat_operacional_n3, manualRequest.mesa_atendimento]
      .some((value) => displayValue(value).toLocaleLowerCase("pt-BR").includes(normalizedFilter))
      ? manualRequest
      : null
  }, [filter, manualRequest])
  const visibleRequests = useMemo(
    () => filteredManualRequest ? [filteredManualRequest, ...filteredRequests] : filteredRequests,
    [filteredManualRequest, filteredRequests],
  )
  const rowKeyOccurrences = new Map<string, number>()

  function selectRequest(request: PendingServiceNowRitm) {
    setSelectedRequest(request)
    onSelectRequest?.(request)
  }

  return (
    <Card className="overflow-hidden rounded-2xl border-petrobras-green/15 py-0 shadow-[var(--sigac-shadow-surface)]">
      <CardHeader className="border-b border-petrobras-green/10 bg-petrobras-green/5 px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <InboxIcon aria-hidden="true" className="size-4 text-primary" />
          Fila de RITMs pendentes
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 p-3 sm:p-4">
        {error ? <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <Badge variant="secondary" className="w-fit">{requestsWithRitmNumber.length} registro{requestsWithRitmNumber.length === 1 ? "" : "s"} nesta página · até 15</Badge>
          <div className="flex w-full flex-col gap-2 sm:w-80">
            <label htmlFor="pending-ritm-filter" className="text-xs font-medium">Filtrar nesta página</label>
            <div className="relative">
              <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="pending-ritm-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="RITM, status, atendente ou categoria" className="h-9 rounded-lg border-petrobras-green/20 bg-background pl-9 text-sm shadow-sm focus-visible:border-petrobras-green focus-visible:ring-petrobras-green/20" />
            </div>
          </div>
        </div>

        {visibleRequests.length === 0 ? (
          <Empty className="min-h-48 rounded-xl border border-dashed border-border/70">
            <EmptyHeader>
              <EmptyMedia variant="icon"><InboxIcon aria-hidden="true" /></EmptyMedia>
              <EmptyTitle>Nenhum RITM encontrado</EmptyTitle>
              <EmptyDescription>{filter ? "Tente outro termo ou limpe o filtro para ver os registros desta página." : "Não há RITMs pendentes nesta página."}</EmptyDescription>
            </EmptyHeader>
            {filter ? <Button variant="outline" size="sm" onClick={() => setFilter("")}>Limpar filtro</Button> : null}
          </Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-petrobras-green/10">
            <Table className="min-w-[1200px] [&_th]:h-10 [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-xs">
              <TableCaption className="sr-only">RITMs pendentes e o resultado da busca manual. Selecione uma linha para consultar os dados do formulário e as notas de trabalho.</TableCaption>
              <TableHeader>
                <TableRow className="bg-petrobras-green/5 hover:bg-petrobras-green/5">
                  <TableHead>RITMs</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Atendente</TableHead>
                  <TableHead>Solicitação</TableHead>
                  <TableHead>Operacional</TableHead>
                  <TableHead>Mesa</TableHead>
                  <TableHead>Motivo Canc.</TableHead>
                  <TableHead>Impacto</TableHead>
                  <TableHead>Dt. Atualização</TableHead>
                  <TableHead>Dt. Registro</TableHead>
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
                      <TableCell className="font-mono font-semibold"><span className="inline-flex items-center gap-2"><span>{ritmNumber}</span>{request.origemConsultaManual ? <Badge variant="secondary" className="font-sans">Consulta manual</Badge> : null}</span></TableCell>
                      <TableCell><Badge variant="outline">{displayValue(request.Status)}</Badge></TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.Atendente)}>{displayValue(request.Atendente)}</TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.cat_operacional_n2)}>{displayValue(request.cat_operacional_n2)}</TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.cat_operacional_n3)}>{displayValue(request.cat_operacional_n3)}</TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.mesa_atendimento)}>{displayValue(request.mesa_atendimento)}</TableCell>
                      <TableCell className="max-w-48 truncate" title={displayValue(request.motivo_cancelamento)}>{displayValue(request.motivo_cancelamento)}</TableCell>
                      <TableCell>{displayValue(request.impacto)}</TableCell>
                      <TableCell className="min-w-40"><span className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5" />{formatRequestDate(request.data_atualizacao)}</span></TableCell>
                      <TableCell className="min-w-40"><span className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5" />{formatRequestDate(request.data_registro)}</span></TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {selectedRequest && !selectedRequest.origemConsultaManual ? (
          <section aria-label={`Detalhes do ${displayValue(selectedRequest.IDENTIFICADOR_PAI)}`} className="grid gap-3 border-t border-border/70 pt-4 lg:grid-cols-2">
            <div className="min-w-0 rounded-xl border border-petrobras-green/10 bg-background p-3">
              <h3 className="text-sm font-semibold">Dados do formulário</h3>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 font-mono text-xs leading-5">{prettyJson(selectedRequest.dados_formulario)}</pre>
            </div>
            <div className="min-w-0 rounded-xl border border-petrobras-green/10 bg-background p-3">
              <h3 className="text-sm font-semibold">Notas de trabalho</h3>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 font-mono text-xs leading-5">{prettyJson(selectedRequest.notas_de_trabalho)}</pre>
            </div>
          </section>
        ) : null}

        <div className="flex flex-col gap-2 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground" aria-live="polite">Página {page} · exibindo no máximo 15 RITMs</p>
          <nav aria-label="Paginação dos RITMs pendentes" className="flex items-center gap-2">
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
