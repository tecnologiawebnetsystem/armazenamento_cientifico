"use client"

import { useState, useTransition } from "react"
import {
  Activity,
  Database,
  ListFilter,
  Play,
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
  const [ritm, setRitm] = useState(initialRitm)
  const [activeRitm, setActiveRitm] = useState(initialRitm)
  const [isPending, startTransition] = useTransition()

  const columnEntries = result.ok
    ? entriesWithStableKeys(result.columns, (column) => column)
    : []
  const rowEntries = result.ok
    ? entriesWithStableKeys(
        result.rows,
        (row) => JSON.stringify(row) ?? "registro"
      )
    : []

  function executeQuery(nextRitm = activeRitm) {
    const submittedSql = sql
    startTransition(async () => {
      const nextResult = await submitDatabricksQuery({
        sql: submittedSql,
        ritm: nextRitm,
      })
      setResult(nextResult)
      if (nextResult.ok) {
        setSql(nextResult.sql)
        setActiveRitm(nextRitm)
      }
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

  return (
    <main className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Database aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">
                Ambiente de consulta
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                SIGAC-AIDA
              </h1>
              <p className="text-sm text-muted-foreground">
                Explorador de chamados no Databricks
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 px-3 py-1.5">
              <Activity aria-hidden="true" data-icon="inline-start" />
              Produção
            </Badge>
            <Badge variant="secondary" className="gap-1.5 px-3 py-1.5">
              <ShieldCheck aria-hidden="true" data-icon="inline-start" />
              Somente leitura
            </Badge>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section aria-label="Filtro rápido por RITM">
          <Card className="sigac-surface">
            <CardContent className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex flex-col gap-1">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <ListFilter aria-hidden="true" className="text-primary" />
                  Filtro rápido
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Pesquise um chamado pelo RITM. O escopo do código operacional
                  N2 é aplicado automaticamente.
                </p>
              </div>
              <form
                className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:max-w-2xl"
                onSubmit={(event) => {
                  event.preventDefault()
                  executeQuery(ritm.trim())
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
                        executeQuery("")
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

        <section aria-labelledby="sql-editor-heading">
          <Card className="overflow-hidden">
            <CardHeader className="gap-3 border-b bg-muted/30 px-4 py-4 sm:px-5">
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
                    A abertura traz 20 registros. Escreva um SELECT simples para
                    a tabela SIGAC configurada.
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
                      id="sql-query"
                      value={sql}
                      onChange={(event) => setSql(event.target.value)}
                      onKeyDown={handleEditorKeyDown}
                      maxLength={4000}
                      spellCheck={false}
                      autoCapitalize="off"
                      autoCorrect="off"
                      aria-describedby="sql-help"
                      className="min-h-40 resize-y rounded-lg border-0 bg-foreground px-4 py-4 font-mono text-sm leading-6 text-background shadow-inner placeholder:text-background/60 focus-visible:ring-primary"
                    />
                  </Field>
                </FieldGroup>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p
                    id="sql-help"
                    className="max-w-3xl text-xs leading-relaxed text-muted-foreground"
                  >
                    Somente leitura: uma única tabela, sem comandos de escrita,
                    JOIN ou subconsultas. O filtro de segurança N2 não pode ser
                    removido. Use Ctrl+Enter para executar.
                  </p>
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
              </form>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="results-heading">
          <Card className="overflow-hidden">
            <CardHeader className="gap-3 border-b bg-card px-4 py-4 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                  <CardTitle
                    id="results-heading"
                    className="flex items-center gap-2"
                  >
                    <Rows3 aria-hidden="true" className="text-primary" />
                    Resultados
                  </CardTitle>
                  <CardDescription>
                    {activeRitm
                      ? `Filtro RITM aplicado: ${activeRitm}`
                      : "Registros autorizados pelo escopo operacional N2."}
                  </CardDescription>
                </div>
                {result.ok ? (
                  <Badge variant="secondary" className="w-fit px-3 py-1.5">
                    {result.rows.length}{" "}
                    {result.rows.length === 1 ? "registro" : "registros"}
                    {result.rows.length === 100 ? " · limite máximo" : ""}
                  </Badge>
                ) : null}
              </div>
            </CardHeader>

            {result.ok ? (
              result.rows.length > 0 ? (
                <div className="max-h-[65svh] overflow-auto">
                  <Table
                    aria-label="Resultados da consulta SQL"
                    className="min-w-max"
                  >
                    <TableHeader className="sticky top-0 z-10 bg-muted">
                      <TableRow className="hover:bg-muted">
                        <TableHead className="sticky left-0 z-20 w-14 bg-muted text-right font-mono text-xs text-muted-foreground">
                          #
                        </TableHead>
                        {columnEntries.map(({ value: column, key }) => (
                          <TableHead
                            key={key}
                            className="max-w-72 align-top font-mono text-xs font-semibold"
                          >
                            {column}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rowEntries.map(
                        ({ value: row, key: rowKey }, rowIndex) => (
                          <TableRow
                            key={rowKey}
                            className="odd:bg-card even:bg-muted/20"
                          >
                            <TableCell className="sticky left-0 bg-inherit text-right font-mono text-xs text-muted-foreground">
                              {rowIndex + 1}
                            </TableCell>
                            {columnEntries.map(
                              ({ key: columnKey }, columnIndex) => (
                                <TableCell
                                  key={`${rowKey}-${columnKey}`}
                                  className="max-w-80 font-mono text-xs leading-5 break-all whitespace-pre-wrap"
                                >
                                  {formatCell(row[columnIndex])}
                                </TableCell>
                              )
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
                      Ajuste o RITM ou a consulta SQL e tente novamente.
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
    </main>
  )
}
