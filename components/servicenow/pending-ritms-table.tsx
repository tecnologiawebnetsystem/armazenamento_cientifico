"use client"

import { useMemo, useState } from "react"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, EyeIcon, InboxIcon, PlayCircleIcon, RefreshCwIcon, SearchIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PendingServiceNowRitm } from "@/lib/servicenow"

type PendingRitmsTableProps = {
  requests: PendingServiceNowRitm[]
  page: number
  hasNext: boolean
  onPageChange: (page: number) => void
  onOpenRitm: (ritmNumber: string) => void
  onRefresh: () => void
  isRefreshing: boolean
  error?: string
}

type ExpandedJson = { title: string; value: unknown } | null

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function formatRequestDate(value: unknown) {
  const text = displayValue(value)
  if (text === "—") return text
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date)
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

function JsonCell({ title, value, onExpand }: { title: string; value: unknown; onExpand: (item: ExpandedJson) => void }) {
  if (value === null || value === undefined || value === "") return <span className="text-muted-foreground">—</span>
  return (
    <Button variant="outline" size="sm" className="h-8" onClick={() => onExpand({ title, value })}>
      <EyeIcon data-icon="inline-start" />Ver dados
    </Button>
  )
}

export function PendingRitmsTable({ requests, page, hasNext, onPageChange, onOpenRitm, onRefresh, isRefreshing, error }: PendingRitmsTableProps) {
  const [filter, setFilter] = useState("")
  const [expandedJson, setExpandedJson] = useState<ExpandedJson>(null)
  const filteredRequests = useMemo(() => {
    const normalizedFilter = filter.trim().toLocaleLowerCase("pt-BR")
    if (!normalizedFilter) return requests
    return requests.filter((request) => [
      request.IDENTIFICADOR_PAI,
      request.Status,
      request.Atendente,
      request.cat_operacional_n2,
      request.cat_operacional_n3,
      request.mesa_atendimento,
    ].some((value) => displayValue(value).toLocaleLowerCase("pt-BR").includes(normalizedFilter)))
  }, [filter, requests])

  return (
    <Card className="overflow-hidden rounded-2xl border-petrobras-green/15 py-0 shadow-[var(--sigac-shadow-surface)]">
      <CardHeader className="border-b border-petrobras-green/10 bg-petrobras-green/5 gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm">
            <InboxIcon aria-hidden="true" className="size-4 text-primary" />
            Fila de RITMs pendentes
          </CardTitle>
          <CardDescription>Registros SIGAC-AIDA pendentes, ordenados pela data de registro mais recente.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={isRefreshing}>
          <RefreshCwIcon data-icon="inline-start" className={isRefreshing ? "animate-spin" : undefined} />Atualizar fila
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 p-3 sm:p-4">
        {error ? <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <Badge variant="secondary" className="w-fit">{requests.length} registro{requests.length === 1 ? "" : "s"} nesta página · até 15</Badge>
          <div className="flex w-full flex-col gap-2 sm:w-80">
            <label htmlFor="pending-ritm-filter" className="text-xs font-medium">Filtrar nesta página</label>
            <div className="relative">
              <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="pending-ritm-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="RITM, status, atendente ou categoria" className="h-9 rounded-lg border-petrobras-green/20 bg-background pl-9 text-sm shadow-sm focus-visible:border-petrobras-green focus-visible:ring-petrobras-green/20" />
            </div>
          </div>
        </div>

        {filteredRequests.length === 0 ? (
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
            <Table className="min-w-[1500px] [&_th]:h-10 [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_td]:px-3 [&_td]:py-2.5">
              <TableCaption className="sr-only">RITMs pendentes da tabela SIGAC-AIDA, com até 15 registros por página.</TableCaption>
              <TableHeader>
                <TableRow className="bg-petrobras-green/5 hover:bg-petrobras-green/5">
                  <TableHead>RITM</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Atendente</TableHead>
                  <TableHead>Categoria N2</TableHead>
                  <TableHead>Categoria N3</TableHead>
                  <TableHead>Mesa de atendimento</TableHead>
                  <TableHead>Motivo do cancelamento</TableHead>
                  <TableHead>Impacto</TableHead>
                  <TableHead>Atualizado em</TableHead>
                  <TableHead>Registrado em</TableHead>
                  <TableHead>Dados do formulário</TableHead>
                  <TableHead>Notas de trabalho</TableHead>
                  <TableHead className="text-right">Ação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRequests.map((request) => {
                  const ritmNumber = displayValue(request.IDENTIFICADOR_PAI)
                  return (
                    <TableRow key={ritmNumber} className="transition-colors hover:bg-petrobras-yellow/10">
                      <TableCell className="font-mono text-sm font-semibold">{ritmNumber}</TableCell>
                      <TableCell><Badge variant="outline">{displayValue(request.Status)}</Badge></TableCell>
                      <TableCell className="max-w-48 truncate text-sm" title={displayValue(request.Atendente)}>{displayValue(request.Atendente)}</TableCell>
                      <TableCell className="max-w-48 truncate text-sm" title={displayValue(request.cat_operacional_n2)}>{displayValue(request.cat_operacional_n2)}</TableCell>
                      <TableCell className="max-w-48 truncate text-sm" title={displayValue(request.cat_operacional_n3)}>{displayValue(request.cat_operacional_n3)}</TableCell>
                      <TableCell className="max-w-48 truncate text-sm" title={displayValue(request.mesa_atendimento)}>{displayValue(request.mesa_atendimento)}</TableCell>
                      <TableCell className="max-w-48 truncate text-sm" title={displayValue(request.motivo_cancelamento)}>{displayValue(request.motivo_cancelamento)}</TableCell>
                      <TableCell className="text-sm">{displayValue(request.impacto)}</TableCell>
                      <TableCell className="min-w-40"><span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5" />{formatRequestDate(request.data_atualizacao)}</span></TableCell>
                      <TableCell className="min-w-40"><span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarDaysIcon aria-hidden="true" className="size-3.5" />{formatRequestDate(request.data_registro)}</span></TableCell>
                      <TableCell><JsonCell title="Dados do formulário" value={request.dados_formulario} onExpand={setExpandedJson} /></TableCell>
                      <TableCell><JsonCell title="Notas de trabalho" value={request.notas_de_trabalho} onExpand={setExpandedJson} /></TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => onOpenRitm(ritmNumber)} aria-label={`Iniciar atendimento do ${ritmNumber}`} disabled={!/^RITM\d{5,}$/i.test(ritmNumber)}>
                          <PlayCircleIcon data-icon="inline-start" />Atender
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}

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

      <Dialog open={expandedJson !== null} onOpenChange={(open) => { if (!open) setExpandedJson(null) }}>
        <DialogContent className="max-h-[85svh] w-full overflow-hidden border-petrobras-green/20 bg-card sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-petrobras-blue">{expandedJson?.title ?? "Dados do RITM"}</DialogTitle>
            <DialogDescription>Conteúdo estruturado retornado pela tabela SIGAC-AIDA.</DialogDescription>
          </DialogHeader>
          <pre className="max-h-[60svh] overflow-auto rounded-lg border border-border bg-muted/40 p-4 font-mono text-xs leading-6 whitespace-pre-wrap break-words">{expandedJson ? prettyJson(expandedJson.value) : ""}</pre>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
