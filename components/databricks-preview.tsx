import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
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
  result,
}: {
  result: DatabricksQueryResult
}) {
  const columnEntries = result.ok
    ? entriesWithStableKeys(result.columns, (column) => column)
    : []
  const rowEntries = result.ok
    ? entriesWithStableKeys(
        result.rows,
        (row) => JSON.stringify(row) ?? "registro"
      )
    : []

  return (
    <main className="min-h-svh bg-background px-4 py-8 text-foreground sm:px-8 sm:py-12">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-muted-foreground">
              Validação de integração
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              Acesso ao Databricks
            </h1>
            <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
              Primeiros 10 registros de{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs break-all text-foreground">
                dt0000_prd.itsm_consumo.vw_itsm_chamados_a
              </code>
            </p>
          </div>
          <Badge variant="outline" className="w-fit shrink-0">
            Produção
          </Badge>
        </header>

        {result.ok ? (
          <Card>
            <CardHeader>
              <CardTitle>Registros retornados</CardTitle>
              <CardDescription>
                {result.rows.length} de até 10 registros exibidos.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {result.rows.length === 0 ? (
                <p
                  className="py-8 text-center text-sm text-muted-foreground"
                  role="status"
                >
                  A consulta foi executada, mas a tabela não retornou registros.
                </p>
              ) : (
                <Table aria-label="Primeiros 10 registros da tabela de chamados">
                  <TableHeader>
                    <TableRow>
                      {columnEntries.map(({ value: column, key }) => (
                        <TableHead key={key} className="align-top">
                          {column}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rowEntries.map(({ value: row, key: rowKey }) => (
                      <TableRow key={rowKey}>
                        {columnEntries.map(
                          ({ key: columnKey }, columnIndex) => (
                            <TableCell
                              key={`${rowKey}-${columnKey}`}
                              className="max-w-72 align-top break-all whitespace-normal"
                            >
                              {formatCell(row[columnIndex])}
                            </TableCell>
                          )
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card role="alert" className="border-destructive/40">
            <CardHeader>
              <CardTitle className="text-destructive">
                Não foi possível consultar os registros
              </CardTitle>
              <CardDescription className="text-foreground">
                {result.error}
              </CardDescription>
            </CardHeader>
          </Card>
        )}
      </div>
    </main>
  )
}
