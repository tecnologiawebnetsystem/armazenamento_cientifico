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
            <CardContent>
              <section
                aria-label="Diagnóstico técnico da consulta"
                className="rounded-lg border bg-muted/30 p-4"
              >
                <h2 className="text-sm font-semibold">Diagnóstico técnico</h2>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Endpoint</dt>
                    <dd>
                      <code>GET /api/databricks/records</code>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Status HTTP</dt>
                    <dd>
                      {result.diagnostic?.httpStatus ?? "Sem resposta HTTP"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Código</dt>
                    <dd>
                      <code>
                        {result.diagnostic?.errorCode ?? "Não informado"}
                      </code>
                    </dd>
                  </div>
                  <div className="sm:col-span-3">
                    <dt className="text-muted-foreground">ID da requisição</dt>
                    <dd className="font-mono text-xs break-all">
                      {result.diagnostic?.requestId ?? "Não recebido"}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  Use o ID da requisição para localizar a tentativa nos logs do
                  terminal do backend. Nenhum token ou segredo é exibido aqui.
                </p>
                {result.diagnostic?.errorCode ===
                "DATABRICKS_CONFIG_INVALID" ? (
                  <p className="mt-2 text-sm leading-relaxed">
                    Revise os formatos no <code>back-end/.env</code>. O hostname
                    deve ser apenas <code>adb-…azuredatabricks.net</code>, sem
                    protocolo e sem aspas desemparelhadas; reinicie o backend
                    depois de editar.
                  </p>
                ) : null}
                {result.diagnostic?.errorCode ===
                "DATABRICKS_CONFIG_MISSING" ? (
                  <p className="mt-2 text-sm leading-relaxed">
                    Confirme se as variáveis indicadas estão no
                    <code> back-end/.env</code> carregado pelo processo e
                    reinicie o backend.
                  </p>
                ) : null}
                {result.diagnostic?.errorCode === "BACKEND_UNREACHABLE" ? (
                  <p className="mt-2 text-sm leading-relaxed">
                    Confira se a API FastAPI está ativa em
                    <code> http://localhost:8080</code> e consulte o terminal do
                    backend.
                  </p>
                ) : null}
              </section>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  )
}
