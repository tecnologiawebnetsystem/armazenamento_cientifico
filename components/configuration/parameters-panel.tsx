"use client"

import useSWR from "swr"
import { CloudIcon, FolderOpenIcon, LockKeyholeIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getAuditFolderParameter } from "@/lib/api-client"

const environmentLabels: Record<string, string> = {
  development: "Desenvolvimento local",
  dev: "Desenvolvimento",
  local: "Local",
  dsv: "DSV",
  hmg: "HMG",
  prd: "PRD",
  production: "Produção",
}

export function ParametersPanel() {
  const { data, error, isLoading } = useSWR("audit-folder-parameter", getAuditFolderParameter)
  const environment = data?.environment
  const sourceLabel = data?.source === "local" ? "Arquivo .env" : "Variável do ambiente AWS"

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Somente consulta</Badge>
          {environment ? <Badge variant="outline">{environmentLabels[environment] ?? environment.toUpperCase()}</Badge> : null}
        </div>
        <CardTitle>Parâmetros do ambiente</CardTitle>
        <CardDescription>
          Valores carregados da configuração do ambiente em execução. Alterações são feitas fora do SIGAC.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="rounded-lg border bg-muted/20 p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <FolderOpenIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            AUDIT_FOLDER
          </div>
          {isLoading ? (
            <Skeleton className="mt-3 h-6 w-2/3" />
          ) : error ? (
            <p className="mt-2 text-sm text-destructive">Não foi possível consultar o parâmetro.</p>
          ) : (
            <p className="mt-2 break-all font-mono text-sm" aria-live="polite">
              {data?.value || "Não configurado"}
            </p>
          )}
          {data ? <p className="mt-3 text-xs text-muted-foreground">Origem: {sourceLabel}</p> : null}
        </div>
        <Alert>
          {data?.source === "local" ? <FolderOpenIcon aria-hidden="true" /> : <CloudIcon aria-hidden="true" />}
          <AlertTitle className="flex items-center gap-2">
            <LockKeyholeIcon aria-hidden="true" className="size-4" />
            Configuração bloqueada para edição
          </AlertTitle>
          <AlertDescription>
            Este painel apenas demonstra o valor efetivo. Para alterá-lo, atualize a variável no arquivo .env local ou nas configurações do ambiente AWS.
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  )
}
