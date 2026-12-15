import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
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
  ritm,
}: {
  result: DatabricksQueryResult
  ritm: string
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
              Chamados filtrados pelo código operacional N2 configurado.
            </p>
          </div>
          <Badge variant="outline" className="w-fit shrink-0">
            Produção
          </Badge>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Filtrar por RITM</CardTitle>
            <CardDescription>
              A busca compara o valor informado com ID_CHAMADO_PAI. O filtro do
              código operacional N2 permanece aplicado.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              method="get"
              className="flex flex-col gap-4 sm:flex-row sm:items-end"
            >
              <FieldGroup className="flex-1">
                <Field>
                  <FieldLabel htmlFor="ritm">RITM:</FieldLabel>
                  <Input
                    id="ritm"
                    name="ritm"
                    type="search"
                    maxLength={128}
                    defaultValue={ritm}
                    placeholder="Digite o RITM"
                    autoComplete="off"
                  />
                  <FieldDescription>
                    Deixe vazio para listar os primeiros 10 chamados do código
                    N2 configurado.
                  </FieldDescription>
                </Field>
              </FieldGroup>
              <Button type="submit">Buscar</Button>
            </form>
          </CardContent>
        </Card>

        {result.ok ? (
          <Card>
            <CardHeader>
              <CardTitle>Registros retornados</CardTitle>
              <CardDescription>
                {ritm
                  ? `ID_CHAMADO_PAI = ${ritm}; ${result.rows.length} de até 10 resultados.`
                  : `${result.rows.length} de até 10 registros do código N2 configurado.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {result.rows.length === 0 ? (
                <p
                  className="py-8 text-center text-sm text-muted-foreground"
                  role="status"
                >
                  Nenhum chamado foi encontrado para os filtros informados.
                </p>
              ) : (
                <Table
                  aria-label={
                    ritm
                      ? `Chamados com ID_CHAMADO_PAI igual a ${ritm}`
                      : "Chamados filtrados pelo código operacional N2"
                  }
                >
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
