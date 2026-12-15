// oxlint-disable-next-line import/no-unassigned-import -- impede que credenciais do servidor cheguem ao bundle do navegador
import "server-only"

const DATABRICKS_HOSTNAME = "adb-671799829240675.15.azuredatabricks.net"
const DATABRICKS_HTTP_PATH = "/sql/1.0/warehouses/1fd972f888afd086"
const TENANT_ID = "5b6f6241-9a57-4be4-8e50-1dfa72e79a57"
const CATALOG = "dt0000_prd"
const SCHEMA = "itsm_consumo"
const TABLE = "vw_itsm_chamados_a"
const OAUTH_SCOPE = "https://databricks.azure.net/.default"
const MAX_ROWS = 10

type OAuthTokenResponse = {
  access_token?: unknown
}

type StatementResponse = {
  status?: {
    state?: string
    error?: {
      error_code?: string
    }
  }
  manifest?: {
    schema?: {
      columns?: Array<{ name?: string }>
    }
  }
  result?: {
    data_array?: unknown[][]
  }
}

export type DatabricksQueryResult =
  | { ok: true; columns: string[]; rows: unknown[][] }
  | { ok: false; error: string }

class DatabricksQueryError extends Error {}

async function getAccessToken() {
  const clientId = process.env.ENTRA_CLIENT_ID
  const clientSecret = process.env.ENTRA_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    throw new DatabricksQueryError(
      "Configure ENTRA_CLIENT_ID e ENTRA_CLIENT_SECRET nas variáveis do projeto para autenticar no Entra ID."
    )
  }

  const response = await fetch(
    `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        scope: OAUTH_SCOPE,
        grant_type: "client_credentials",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    }
  )

  if (!response.ok) {
    if (response.status === 400 || response.status === 401) {
      throw new DatabricksQueryError(
        "O Entra ID recusou as credenciais. Confirme se ENTRA_CLIENT_ID e ENTRA_CLIENT_SECRET pertencem ao mesmo aplicativo e se o segredo ainda está válido."
      )
    }
    throw new DatabricksQueryError(
      "Não foi possível obter autorização no Entra ID. Verifique a configuração do aplicativo e tente novamente."
    )
  }

  const payload = (await response.json()) as OAuthTokenResponse
  if (typeof payload.access_token !== "string" || !payload.access_token) {
    throw new DatabricksQueryError(
      "O Entra ID não retornou um token de acesso para o Databricks."
    )
  }

  return payload.access_token
}

function queryErrorForStatus(status: number) {
  if (status === 401) {
    return "O Databricks não aceitou o token do Entra ID. Confirme a configuração do Service Principal no workspace."
  }
  if (status === 403) {
    return "O Service Principal não tem permissão para usar o SQL Warehouse ou consultar esta tabela. Verifique CAN USE no Warehouse e USE CATALOG, USE SCHEMA e SELECT no Unity Catalog."
  }
  if (status === 400 || status === 404) {
    return "O Databricks não encontrou o Warehouse, catálogo, schema ou tabela informados. Confira os dados de Produção enviados."
  }
  if (status === 429) {
    return "O SQL Warehouse está ocupado. Atualize a página para tentar novamente."
  }
  return "O Databricks não conseguiu executar a consulta. Verifique o estado do SQL Warehouse e tente novamente."
}

export async function getFirstTenDatabricksRecords(): Promise<DatabricksQueryResult> {
  try {
    const warehouseId = DATABRICKS_HTTP_PATH.match(
      /^\/sql\/1\.0\/warehouses\/([A-Za-z0-9-]+)$/
    )?.[1]

    if (!warehouseId) {
      throw new DatabricksQueryError(
        "O caminho do SQL Warehouse não está em um formato válido."
      )
    }

    const accessToken = await getAccessToken()
    const response = await fetch(
      `https://${DATABRICKS_HOSTNAME}/api/2.0/sql/statements`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          warehouse_id: warehouseId,
          catalog: CATALOG,
          schema: SCHEMA,
          statement: `SELECT * FROM \`${CATALOG}\`.\`${SCHEMA}\`.\`${TABLE}\` LIMIT ${MAX_ROWS}`,
          wait_timeout: "50s",
          on_wait_timeout: "CANCEL",
          disposition: "INLINE",
          format: "JSON_ARRAY",
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      }
    )

    if (!response.ok) {
      throw new DatabricksQueryError(queryErrorForStatus(response.status))
    }

    const payload = (await response.json()) as StatementResponse
    if (payload.status?.state !== "SUCCEEDED") {
      if (
        payload.status?.state === "CANCELED" ||
        payload.status?.state === "CANCELLED"
      ) {
        throw new DatabricksQueryError(
          "A consulta excedeu o tempo de espera de 50 segundos. Atualize a página para tentar novamente."
        )
      }
      if (payload.status?.error?.error_code === "PERMISSION_DENIED") {
        throw new DatabricksQueryError(queryErrorForStatus(403))
      }
      throw new DatabricksQueryError(
        "O Databricks não concluiu a consulta. Verifique as permissões do Service Principal e o estado do SQL Warehouse."
      )
    }

    const rows = (payload.result?.data_array ?? []).slice(0, MAX_ROWS)
    const declaredColumns = (payload.manifest?.schema?.columns ?? [])
      .map((column) => column.name?.trim() ?? "")
      .filter(Boolean)
    const columnCount = Math.max(
      declaredColumns.length,
      ...rows.map((row) => row.length),
      0
    )
    const columns = Array.from(
      { length: columnCount },
      (_, index) => declaredColumns[index] || `Coluna ${index + 1}`
    )

    return { ok: true, columns, rows }
  } catch (error) {
    if (error instanceof DatabricksQueryError) {
      return { ok: false, error: error.message }
    }
    if (error instanceof Error && error.name === "TimeoutError") {
      return {
        ok: false,
        error:
          "A conexão excedeu o tempo limite. Verifique a rede e se o SQL Warehouse está ativo.",
      }
    }
    return {
      ok: false,
      error:
        "Não foi possível conectar ao Databricks. Verifique a rede e tente novamente.",
    }
  }
}
