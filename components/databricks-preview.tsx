"use client"

import { useRef, useState, useTransition } from "react"
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Database,
  Download,
  FileSpreadsheet,
  ListFilter,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  ShieldCheck,
  X,
} from "lucide-react"
import { executeDatabricksQuery as submitDatabricksQuery } from "@/app/sigac-aida/actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import type { DatabricksQueryResult } from "@/lib/databricks"

function formatCell(value: unknown) {
  if (value === null || value === undefined) return "—"
  if (typeof value === "object") return JSON.stringify(value) ?? "—"
  return String(value)
}

function safeExportValue(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return ""
  if (typeof value === "number" || typeof value === "boolean") return value

  const text =
    typeof value === "object" ? (JSON.stringify(value) ?? "") : String(value)
  return /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text
}

function downloadBlob(blob: Blob, extension: "csv" | "xlsx") {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-")

  anchor.href = url
  anchor.download = `sigac-aida-resultados-${timestamp}.${extension}`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function entriesWithStableKeys<T>(values: T[], keyOf: (value: T) => string) {
  const occurrences = new Map<string, number>()

  return values.map((value) => {
    const baseKey = keyOf(value)
    const occurrence = occurrences.get(baseKey) ?? 0
    occurrences.set(baseKey, occurrence + 1)
    return { value, key: `${baseKey}-${occurrence}` }
  })
}

export function DatabricksPreview({
  result: initialResult,
  ritm: initialRitm,
}: {
  result: DatabricksQueryResult
  ritm: string
}) {
  const [result, setResult] = useState(initialResult)
  const [sql, setSql] = useState(initialResult.ok ? initialResult.sql : "")
  const [defaultSql] = useState(initialResult.ok ? initialResult.sql : "")
  const [availableColumns] = useState(
    initialResult.ok ? initialResult.columns : []
  )
  const [ritm, setRitm] = useState(initialRitm)
  const [activeRitm, setActiveRitm] = useState(initialRitm)
  const [isViewExpanded, setIsViewExpanded] = useState(false)
  const [expandedCell, setExpandedCell] = useState<{
    column: string
    value: string
  } | null>(null)
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({})
  const [sortState, setSortState] = useState<{
    column: string
    direction: "asc" | "desc"
  } | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const sqlEditorRef = useRef<HTMLTextAreaElement>(null)

  const viewName = initialResult.ok
    ? (initialResult.sql.match(
        /\bFROM\s+(?:`[^`]+`\.){0,2}`?([A-Za-z_][A-Za-z0-9_]*)`?/i
      )?.[1] ?? "vw_itsm_chamados")
    : "vw_itsm_chamados"

  const columnEntries = result.ok
    ? entriesWithStableKeys(result.columns, (column) => column)
    : []
  const filteredRows = result.ok
    ? result.rows
        .map((row, originalIndex) => ({ row, originalIndex }))
        .filter(({ row }) =>
          result.columns.every((column, columnIndex) => {
            const filterValue = columnFilters[column]
              ?.trim()
              .toLocaleLowerCase()
            return (
              !filterValue ||
              formatCell(row[columnIndex])
                .toLocaleLowerCase()
                .includes(filterValue)
            )
          })
        )
        .toSorted((left, right) => {
          if (!sortState) return left.originalIndex - right.originalIndex

          const sortIndex = result.columns.indexOf(sortState.column)
          if (sortIndex < 0) return left.originalIndex - right.originalIndex

          const leftValue = left.row[sortIndex]
          const rightValue = right.row[sortIndex]
          let comparison = 0

          if (leftValue === null || leftValue === undefined) {
            comparison = rightValue === null || rightValue === undefined ? 0 : 1
          } else if (rightValue === null || rightValue === undefined) {
            comparison = -1
          } else if (
            typeof leftValue === "number" &&
            typeof rightValue === "number"
          ) {
            comparison = leftValue - rightValue
          } else {
            comparison = formatCell(leftValue).localeCompare(
              formatCell(rightValue),
              undefined,
              { numeric: true, sensitivity: "base" }
            )
          }

          if (comparison === 0) return left.originalIndex - right.originalIndex
          return sortState.direction === "asc" ? comparison : -comparison
        })
        .map(({ row }) => row)
    : []
  const rowEntries = result.ok
    ? entriesWithStableKeys(
        filteredRows,
        (row) => JSON.stringify(row) ?? "registro"
      )
    : []
  const hasActiveFilters = Object.values(columnFilters).some((value) =>
    value.trim()
  )

  function executeQuery(nextRitm = "", useDefaultSql = false) {
    const submittedSql = useDefaultSql ? defaultSql || sql : sql
    startTransition(async () => {
      const nextResult = await submitDatabricksQuery({
        sql: submittedSql,
        ritm: nextRitm,
      })
      setResult(nextResult)
      if (nextResult.ok) {
        setSql(nextResult.sql)
        setActiveRitm(nextRitm)
        if (!nextRitm) setRitm("")
      }
    })
  }

  function insertColumn(column: string) {
    const editor = sqlEditorRef.current
    if (!editor) return

    const start = editor.selectionStart
    const end = editor.selectionEnd
    const nextSql = `${sql.slice(0, start)}\`${column}\`${sql.slice(end)}`
    setSql(nextSql)
    requestAnimationFrame(() => {
      editor.focus()
      const cursor = start + column.length + 2
      editor.setSelectionRange(cursor, cursor)
    })
  }

  function handleEditorKeyDown(
    event: React.KeyboardEvent<HTMLTextAreaElement>
  ) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return
      event.preventDefault()
      executeQuery()
    }
  }

  function toggleSort(column: string) {
    setSortState((current) => {
      if (current?.column !== column) return { column, direction: "asc" }
      if (current.direction === "asc") return { column, direction: "desc" }
      return null
    })
  }

  function exportCsv() {
    if (!result.ok) return

    setExportError(null)
    try {
      const rows = [
        result.columns,
        ...filteredRows.map((row) =>
          result.columns.map((_, columnIndex) =>
            safeExportValue(row[columnIndex])
          )
        ),
      ]
      const csv = rows
        .map((row) =>
          row
            .map((value) => `"${String(value).replaceAll('"', '""')}"`)
            .join(",")
        )
        .join("\r\n")

      downloadBlob(
        new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
        "csv"
      )
    } catch {
      setExportError("Não foi possível exportar os resultados em CSV.")
    }
  }

  async function exportExcel() {
    if (!result.ok) return

    setExportError(null)
    try {
      const { default: ExcelJS } = await import("exceljs")
      const workbook = new ExcelJS.Workbook()
      workbook.creator = "SIGAC-AIDA"
      const worksheet = workbook.addWorksheet("Resultados")

      worksheet.addRow(result.columns)
      filteredRows.forEach((row) => {
        worksheet.addRow(
          result.columns.map((_, columnIndex) =>
            safeExportValue(row[columnIndex])
          )
        )
      })
      result.columns.forEach((column, index) => {
        worksheet.getColumn(index + 1).width = Math.min(
          Math.max(column.length + 2, 12),
          40
        )
      })
      if (result.columns.length > 0) {
        worksheet.autoFilter = {
          from: { row: 1, column: 1 },
          to: { row: 1, column: result.columns.length },
        }
      }
      worksheet.views = [{ state: "frozen", ySplit: 1 }]
      worksheet.getRow(1).font = { bold: true }

      const buffer = await workbook.xlsx.writeBuffer()
      downloadBlob(
        new Blob([new Uint8Array(buffer)], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        "xlsx"
      )
    } catch {
      setExportError("Não foi possível exportar os resultados para Excel.")
    }
  }

  return (
    <div className="light -mx-4 min-h-full bg-background text-foreground sm:-mx-6 lg:-mx-8">
      <header className="border-b-4 border-petrobras-yellow bg-petrobras-blue text-primary-foreground">
        <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-petrobras-green text-primary-foreground shadow-sm ring-2 ring-petrobras-yellow/80">
              <Database aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold tracking-[0.16em] text-petrobras-yellow uppercase">
                Ambiente de consulta · Petrobras
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-balance !text-primary-foreground sm:text-3xl">
                SIGAC-AIDA
              </h1>
              <p className="text-sm text-primary-foreground/80">
                Explorador de chamados no Databricks
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="gap-1.5 border border-primary-foreground/25 bg-primary-foreground/10 px-3 py-1.5 text-primary-foreground">
              <Activity aria-hidden="true" data-icon="inline-start" />
              Produção
            </Badge>
            <Badge className="gap-1.5 border border-petrobras-yellow/60 bg-petrobras-yellow px-3 py-1.5 text-foreground">
              <ShieldCheck aria-hidden="true" data-icon="inline-start" />
              Somente leitura
            </Badge>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section
          aria-label="Como consultar um chamado"
          className="rounded-2xl border border-petrobras-green/15 bg-card p-4 shadow-[var(--sigac-shadow-surface)] sm:p-5"
        >
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-sm font-semibold text-petrobras-blue">
              Consulta em três passos
            </h2>
            <p className="text-xs text-muted-foreground">
              O escopo de segurança N2 é aplicado automaticamente.
            </p>
          </div>
          <ol className="grid gap-3 sm:grid-cols-3">
            <li className="flex items-center gap-3 rounded-xl bg-petrobras-green/5 p-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-petrobras-green text-sm font-bold text-primary-foreground">
                1
              </span>
              <span className="text-sm leading-relaxed">
                <strong>Localize</strong> pelo número do RITM.
              </span>
            </li>
            <li className="flex items-center gap-3 rounded-xl bg-petrobras-yellow/15 p-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-petrobras-yellow text-sm font-bold text-foreground">
                2
              </span>
              <span className="text-sm leading-relaxed">
                <strong>Refine</strong> a consulta no editor SQL, se necessário.
              </span>
            </li>
            <li className="flex items-center gap-3 rounded-xl bg-petrobras-blue/5 p-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-petrobras-blue text-sm font-bold text-primary-foreground">
                3
              </span>
              <span className="text-sm leading-relaxed">
                <strong>Analise</strong> os resultados na tabela abaixo.
              </span>
            </li>
          </ol>
        </section>

        <section aria-label="Filtro rápido por RITM">
          <Card className="sigac-surface overflow-hidden border-petrobras-green/20">
            <CardHeader className="sigac-section-header px-4 py-3 sm:px-5">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="grid size-8 place-items-center rounded-lg bg-petrobras-green/10 text-petrobras-green">
                  <ListFilter aria-hidden="true" />
                </span>
                Filtro rápido por RITM
              </CardTitle>
              <CardDescription>
                Localize um chamado sem editar SQL. O escopo operacional N2
                continua ativo.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex flex-col gap-1">
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Informe o identificador completo do chamado; a consulta padrão
                  será executada automaticamente.
                </p>
              </div>
              <form
                className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:max-w-2xl"
                onSubmit={(event) => {
                  event.preventDefault()
                  executeQuery(ritm.trim(), true)
                }}
              >
                <FieldGroup className="flex-1">
                  <Field>
                    <FieldLabel htmlFor="ritm-filter">RITM</FieldLabel>
                    <Input
                      id="ritm-filter"
                      value={ritm}
                      onChange={(event) => setRitm(event.target.value)}
                      maxLength={128}
                      placeholder="Ex.: RITM2522209"
                      autoComplete="off"
                    />
                  </Field>
                </FieldGroup>
                <div className="flex gap-2">
                  {activeRitm ? (
                    <Button
                      type="button"
                      variant="outline"
                      aria-label="Limpar filtro RITM"
                      onClick={() => {
                        setRitm("")
                        executeQuery("", true)
                      }}
                      disabled={isPending}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  ) : null}
                  <Button type="submit" disabled={isPending}>
                    {isPending ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Search aria-hidden="true" data-icon="inline-start" />
                    )}
                    Buscar RITM
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </section>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 lg:sticky lg:top-4 lg:w-72">
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border bg-muted/30 px-4 py-4">
                <CardTitle className="flex items-center gap-2 text-base">
                  <span className="grid size-8 place-items-center rounded-lg bg-petrobras-green/10 text-petrobras-green">
                    <Database aria-hidden="true" />
                  </span>
                  Explorador de campos
                </CardTitle>
                <CardDescription>
                  Escolha um campo para inserir na consulta
                </CardDescription>
              </CardHeader>
              <CardContent className="p-2">
                <div className="flex items-center gap-1 rounded-md px-2 py-2 text-sm font-medium">
                  <Database
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
                  <span className="min-w-0 flex-1 truncate" title={viewName}>
                    {viewName}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${isViewExpanded ? "Recolher" : "Expandir"} campos de ${viewName}`}
                    aria-expanded={isViewExpanded}
                    onClick={() => setIsViewExpanded((expanded) => !expanded)}
                  >
                    {isViewExpanded ? (
                      <Minus aria-hidden="true" />
                    ) : (
                      <Plus aria-hidden="true" />
                    )}
                  </Button>
                </div>
                {isViewExpanded ? (
                  <div className="ml-4 flex max-h-80 flex-col gap-1 overflow-auto border-l border-border py-1 pl-3">
                    {availableColumns.length > 0 ? (
                      availableColumns.map((column) => (
                        <button
                          key={column}
                          type="button"
                          onClick={() => insertColumn(column)}
                          title={`Inserir ${column} no editor SQL`}
                          className="flex min-h-8 items-center gap-2 rounded px-2 text-left font-mono text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <span className="size-1.5 shrink-0 rounded-full bg-primary/70" />
                          <span className="truncate">{column}</span>
                        </button>
                      ))
                    ) : (
                      <p className="px-2 py-2 text-xs text-muted-foreground">
                        Os campos serão exibidos após carregar os metadados da
                        view.
                      </p>
                    )}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <section aria-labelledby="sql-editor-heading">
              <Card className="overflow-hidden">
                <CardHeader className="gap-3 border-b border-border bg-muted/30 px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <CardTitle
                        id="sql-editor-heading"
                        className="flex items-center gap-2"
                      >
                        <span className="font-mono text-primary">&gt;_</span>
                        Editor SQL
                      </CardTitle>
                      <CardDescription>
                        A abertura traz 20 registros. Escreva um SELECT simples
                        para a tabela SIGAC configurada.
                      </CardDescription>
                    </div>
                    <Badge variant="outline" className="font-mono text-xs">
                      SELECT · LIMIT até 100
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
                  <form
                    className="flex flex-col gap-4"
                    onSubmit={(event) => {
                      event.preventDefault()
                      executeQuery()
                    }}
                  >
                    <FieldGroup>
                      <Field>
                        <FieldLabel htmlFor="sql-query" className="sr-only">
                          Consulta SQL
                        </FieldLabel>
                        <Textarea
                          ref={sqlEditorRef}
                          id="sql-query"
                          value={sql}
                          onChange={(event) => setSql(event.target.value)}
                          onKeyDown={handleEditorKeyDown}
                          maxLength={4000}
                          spellCheck={false}
                          autoCapitalize="off"
                          autoCorrect="off"
                          aria-describedby="sql-help"
                          className="min-h-40 resize-y rounded-lg border border-border bg-card px-4 py-4 font-mono text-sm leading-6 text-foreground shadow-inner placeholder:text-muted-foreground focus-visible:ring-primary"
                        />
                      </Field>
                    </FieldGroup>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p
                        id="sql-help"
                        className="max-w-3xl text-xs leading-relaxed text-muted-foreground"
                      >
                        Somente leitura: uma única tabela, sem comandos de
                        escrita, JOIN ou subconsultas. O filtro de segurança N2
                        não pode ser removido. Use Ctrl+Enter para executar.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        {defaultSql && sql !== defaultSql ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setSql(defaultSql)}
                            disabled={isPending}
                          >
                            <RotateCcw
                              aria-hidden="true"
                              data-icon="inline-start"
                            />
                            Restaurar padrão
                          </Button>
                        ) : null}
                        <Button
                          type="submit"
                          disabled={isPending || !sql.trim()}
                          className="shrink-0"
                        >
                          {isPending ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <Play aria-hidden="true" data-icon="inline-start" />
                          )}
                          Executar consulta
                        </Button>
                      </div>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </section>

            <section aria-labelledby="results-heading">
              <Card className="overflow-hidden">
                <CardHeader className="gap-3 border-b border-border bg-muted/30 px-4 py-4 sm:px-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-col gap-1">
                      <CardTitle
                        id="results-heading"
                        className="flex items-center gap-2"
                      >
                        <span className="grid size-8 place-items-center rounded-md bg-primary/10 text-primary">
                          <Rows3 aria-hidden="true" />
                        </span>
                        Resultados
                      </CardTitle>
                      <CardDescription>
                        {activeRitm
                          ? `Filtro RITM aplicado: ${activeRitm}`
                          : "Registros autorizados pelo escopo operacional N2."}
                      </CardDescription>
                    </div>
                    {result.ok ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {hasActiveFilters ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setColumnFilters({})}
                          >
                            <X aria-hidden="true" data-icon="inline-start" />
                            Limpar filtros
                          </Button>
                        ) : null}
                        <Badge
                          variant="secondary"
                          className="w-fit px-3 py-1.5"
                        >
                          {filteredRows.length} / {result.rows.length} registros
                          {result.rows.length === 100 ? " · limite máximo" : ""}
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={exportCsv}
                          disabled={isPending || filteredRows.length === 0}
                          aria-label="Exportar resultados filtrados para CSV"
                        >
                          <Download
                            aria-hidden="true"
                            data-icon="inline-start"
                          />
                          CSV
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={exportExcel}
                          disabled={isPending || filteredRows.length === 0}
                          aria-label="Exportar resultados filtrados para Excel"
                        >
                          <FileSpreadsheet
                            aria-hidden="true"
                            data-icon="inline-start"
                          />
                          Excel
                        </Button>
                        {exportError ? (
                          <p
                            className="basis-full text-xs text-destructive"
                            role="alert"
                          >
                            {exportError}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </CardHeader>

                {result.ok ? (
                  rowEntries.length > 0 ? (
                    <div className="max-h-[65svh] overflow-auto">
                      <Table
                        aria-label="Resultados da consulta SQL"
                        className="min-w-[64rem] table-fixed"
                      >
                        <TableHeader className="sticky top-0 z-10 bg-muted/95">
                          <TableRow className="border-border hover:bg-muted/95">
                            <TableHead className="sticky left-0 z-20 w-14 bg-muted/95 text-right font-mono text-xs text-muted-foreground">
                              #
                            </TableHead>
                            {columnEntries.map(
                              ({ value: column, key }, columnIndex) => {
                                const isSorted = sortState?.column === column
                                const sortIcon = !isSorted ? (
                                  <ArrowUpDown
                                    aria-hidden="true"
                                    data-icon="inline-end"
                                    className="text-muted-foreground"
                                  />
                                ) : sortState.direction === "asc" ? (
                                  <ArrowUp
                                    aria-hidden="true"
                                    data-icon="inline-end"
                                    className="text-muted-foreground"
                                  />
                                ) : (
                                  <ArrowDown
                                    aria-hidden="true"
                                    data-icon="inline-end"
                                    className="text-muted-foreground"
                                  />
                                )

                                return (
                                  <TableHead
                                    key={key}
                                    aria-sort={
                                      isSorted
                                        ? sortState.direction === "asc"
                                          ? "ascending"
                                          : "descending"
                                        : "none"
                                    }
                                    className="w-64 max-w-64 border-r border-border align-middle font-mono text-xs font-semibold text-foreground"
                                    title={column}
                                  >
                                    <div className="flex flex-col gap-1.5 py-1">
                                      <button
                                        type="button"
                                        className="flex items-center justify-between gap-2 rounded-sm text-left text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                        onClick={() => toggleSort(column)}
                                        aria-label={`Ordenar por ${column}${isSorted ? (sortState.direction === "asc" ? ", ordem crescente" : ", ordem decrescente") : ""}`}
                                      >
                                        <span className="min-w-0 truncate">
                                          {column}
                                        </span>
                                        {sortIcon}
                                      </button>
                                      <Input
                                        id={`column-filter-${columnIndex}`}
                                        type="search"
                                        value={columnFilters[column] ?? ""}
                                        onChange={(event) =>
                                          setColumnFilters((current) => ({
                                            ...current,
                                            [column]: event.target.value,
                                          }))
                                        }
                                        placeholder="Filtrar..."
                                        aria-label={`Filtrar pela coluna ${column}`}
                                        className="h-8 min-w-0 bg-background font-sans text-xs font-normal text-foreground"
                                      />
                                    </div>
                                  </TableHead>
                                )
                              }
                            )}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rowEntries.map(
                            ({ value: row, key: rowKey }, rowIndex) => (
                              <TableRow
                                key={rowKey}
                                className="h-12 odd:bg-card even:bg-muted/30 hover:bg-petrobras-green/5"
                              >
                                <TableCell className="sticky left-0 w-14 bg-inherit text-right font-mono text-xs text-muted-foreground">
                                  {rowIndex + 1}
                                </TableCell>
                                {columnEntries.map(
                                  (
                                    { value: column, key: columnKey },
                                    columnIndex
                                  ) => {
                                    const value = formatCell(row[columnIndex])
                                    const isLongValue = value.length > 36

                                    return (
                                      <TableCell
                                        key={`${rowKey}-${columnKey}`}
                                        className="w-64 max-w-64 truncate border-r border-border/70 font-mono text-xs"
                                      >
                                        {isLongValue ? (
                                          <button
                                            type="button"
                                            className="block w-full truncate rounded-sm text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                            aria-label={`Ver valor completo da coluna ${column}`}
                                            title="Valor abreviado. Selecione para ver todas as informações."
                                            onClick={() =>
                                              setExpandedCell({ column, value })
                                            }
                                          >
                                            {value}
                                          </button>
                                        ) : (
                                          value
                                        )}
                                      </TableCell>
                                    )
                                  }
                                )}
                              </TableRow>
                            )
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <Empty className="min-h-56 border-0">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Search aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>Nenhum registro encontrado</EmptyTitle>
                        <EmptyDescription>
                          {result.rows.length > 0
                            ? "Nenhum registro corresponde aos filtros por coluna."
                            : "Ajuste o RITM ou a consulta SQL e tente novamente."}
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )
                ) : (
                  <div role="alert" className="flex flex-col gap-3 p-5">
                    <p className="font-medium text-destructive">
                      A consulta não foi concluída
                    </p>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {result.error}
                    </p>
                    {result.diagnostic ? (
                      <p className="font-mono text-xs text-muted-foreground">
                        HTTP {result.diagnostic.httpStatus ?? "—"} ·{" "}
                        {result.diagnostic.errorCode ?? "sem código"}
                        {result.diagnostic.requestId
                          ? ` · ID ${result.diagnostic.requestId}`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                )}

                <Separator />
                <div className="flex flex-col gap-1 bg-muted/20 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <span className="flex items-center gap-2">
                    <ShieldCheck aria-hidden="true" />
                    Consulta limitada à tabela SIGAC autorizada
                  </span>
                  {result.ok ? (
                    <span>
                      {result.columns.length} colunas · máximo de 100 linhas por
                      execução
                    </span>
                  ) : (
                    <span>O filtro de segurança N2 permanece ativo</span>
                  )}
                </div>
              </Card>
            </section>
          </div>
        </div>
      </div>
      <Dialog
        open={expandedCell !== null}
        onOpenChange={(open) => {
          if (!open) setExpandedCell(null)
        }}
      >
        <DialogContent className="light max-h-[85svh] w-full overflow-hidden border-petrobras-green/20 bg-card sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-petrobras-blue">
              Valor completo{expandedCell ? ` · ${expandedCell.column}` : ""}
            </DialogTitle>
            <DialogDescription>
              O texto foi abreviado na tabela para manter cada registro em uma
              linha.
            </DialogDescription>
          </DialogHeader>
          <pre className="max-h-[60svh] overflow-auto rounded-lg border border-border bg-muted/40 p-4 font-mono text-sm leading-relaxed break-all whitespace-pre-wrap text-foreground">
            {expandedCell?.value}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  )
}
