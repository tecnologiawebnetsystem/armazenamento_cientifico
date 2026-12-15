// oxlint-disable-next-line import/no-unassigned-import -- impede que credenciais do servidor cheguem ao bundle do navegador
import "server-only"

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

type DatabricksConfig = {
  tenantId: string
  hostname: string
  httpPath: string
  catalog: string
  schema: string
  table: string
  n2Codigo: string
}

const MAX_RITM_LENGTH = 128

function hasControlCharacters(value: string) {
  return [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f)
  })
}

function getDatabricksConfig(): DatabricksConfig {
  const config = {
    tenantId: process.env.DATABRICKS_TENANT_ID_AIDA?.trim() ?? "",
    hostname: process.env.DATABRICKS_SERVER_HOSTNAME_AIDA?.trim() ?? "",
    httpPath: process.env.DATABRICKS_HTTP_PATH_AIDA?.trim() ?? "",
    catalog: process.env.DATABRICKS_CATALOG_AIDA?.trim() ?? "",
    schema: process.env.DATABRICKS_SCHEMA_AIDA?.trim() ?? "",
    table: process.env.DATABRICKS_TABLE_AIDA?.trim() ?? "",
    n2Codigo: process.env.DATABRICKS_N2_CODIGO?.trim() ?? "",
  }

  if (Object.values(config).some((value) => !value)) {
    throw new DatabricksQueryError(
      "Configure as seis variáveis DATABRICKS_*_AIDA e DATABRICKS_N2_CODIGO nas variáveis de ambiente do projeto."
    )
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      config.tenantId
    ) ||
    !/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.azuredatabricks\.net$/i.test(
      config.hostname
    ) ||
    !/^\/sql\/1\.0\/warehouses\/[A-Za-z0-9-]+$/.test(config.httpPath) ||
    ![config.catalog, config.schema, config.table].every((identifier) =>
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(identifier)
    ) ||
    config.n2Codigo.length > MAX_RITM_LENGTH ||
    hasControlCharacters(config.n2Codigo)
  ) {
    throw new DatabricksQueryError(
      "Uma ou mais configurações do Databricks AIDA têm formato inválido. Confira tenant, hostname, HTTP path, catálogo, schema, tabela e código N2."
    )
  }

  return config
}

function normalizeRitm(value?: string) {
  const ritm = value?.trim()
  if (!ritm) return undefined

  if (
    ritm.length > MAX_RITM_LENGTH ||
    hasControlCharacters(ritm)
  ) {
    throw new DatabricksQueryError(
      `O RITM deve ter no máximo ${MAX_RITM_LENGTH} caracteres imprimíveis.`
    )
  }

  return ritm
}

async function getAccessToken(tenantId: string) {
  const clientId = process.env.ENTRA_CLIENT_ID
  const clientSecret = process.env.ENTRA_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    throw new DatabricksQueryError(
      "Configure ENTRA_CLIENT_ID e ENTRA_CLIENT_SECRET nas variáveis do projeto para autenticar no Entra ID."
    )
  }

  const response = await fetch(
    `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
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

export async function getFirstTenDatabricksRecords(
  ritmInput?: string
): Promise<DatabricksQueryResult> {
  try {
    const config = getDatabricksConfig()
    const ritm = normalizeRitm(ritmInput)
    const warehouseId = config.httpPath.match(
      /^\/sql\/1\.0\/warehouses\/([A-Za-z0-9-]+)$/
    )?.[1]

    if (!warehouseId) {
      throw new DatabricksQueryError(
        "O caminho do SQL Warehouse não está em um formato válido."
      )
    }

    const statement = `SELECT * FROM \`${config.catalog}\`.\`${config.schema}\`.\`${config.table}\` WHERE CAT_OPERACIONAL_N2_CODIGO = :n2_codigo${ritm ? " AND ID_CHAMADO_PAI = :ritm" : ""} LIMIT ${MAX_ROWS}`
    const parameters = [
      { name: "n2_codigo", value: config.n2Codigo, type: "STRING" },
      ...(ritm ? [{ name: "ritm", value: ritm, type: "STRING" }] : []),
    ]
    const accessToken = await getAccessToken(config.tenantId)
    const response = await fetch(
      `https://${config.hostname}/api/2.0/sql/statements`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          warehouse_id: warehouseId,
          catalog: config.catalog,
          schema: config.schema,
          statement,
          parameters,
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
