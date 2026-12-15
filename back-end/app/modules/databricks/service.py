import logging
import re
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import settings

logger = logging.getLogger(__name__)
MAX_ROWS = 10
MAX_RITM_LENGTH = 128
TENANT_PATTERN = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
HOST_PATTERN = re.compile(
    r"^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.azuredatabricks\.net$",
    re.IGNORECASE,
)
HTTP_PATH_PATTERN = re.compile(r"^/sql/1\.0/warehouses/[A-Za-z0-9-]+$")
IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
CONFIG_ENV_NAMES = {
    "tenant_id": "DATABRICKS_TENANT_ID_AIDA",
    "hostname": "DATABRICKS_SERVER_HOSTNAME_AIDA",
    "http_path": "DATABRICKS_HTTP_PATH_AIDA",
    "catalog": "DATABRICKS_CATALOG_AIDA",
    "schema": "DATABRICKS_SCHEMA_AIDA",
    "table": "DATABRICKS_TABLE_AIDA",
    "n2_codigo": "DATABRICKS_N2_CODIGO",
    "client_id": "DATABRICKS_CLIENT_ID",
    "client_secret": "DATABRICKS_CLIENT_SECRET",
    "oauth_scope": "DATABRICKS_OAUTH_SCOPE",
}


def _configuration() -> dict[str, str]:
    config = {
        "tenant_id": settings.databricks_tenant_id_aida.strip(),
        "hostname": settings.databricks_server_hostname_aida.strip(),
        "http_path": settings.databricks_http_path_aida.strip(),
        "catalog": settings.databricks_catalog_aida.strip(),
        "schema": settings.databricks_schema_aida.strip(),
        "table": settings.databricks_table_aida.strip(),
        "n2_codigo": settings.databricks_n2_codigo.strip(),
        "client_id": settings.databricks_client_id_aida.strip(),
        "client_secret": settings.databricks_client_secret_aida.strip(),
        "oauth_scope": settings.databricks_oauth_scope.strip(),
    }
    missing = [CONFIG_ENV_NAMES[key] for key, value in config.items() if not value]
    if missing:
        fields = ",".join(missing)
        logger.error("databricks_configuration_missing fields=%s", fields)
        raise HTTPException(
            status_code=503,
            detail=f"Configuração incompleta. Variáveis ausentes: {', '.join(missing)}.",
            headers={"X-Diagnostic-Code": "DATABRICKS_CONFIG_MISSING"},
        )

    invalid = []
    if not TENANT_PATTERN.fullmatch(config["tenant_id"]):
        invalid.append("tenant_id")
    if not HOST_PATTERN.fullmatch(config["hostname"]):
        invalid.append("hostname")
    if not HTTP_PATH_PATTERN.fullmatch(config["http_path"]):
        invalid.append("http_path")
    for key in ("catalog", "schema", "table"):
        if not IDENTIFIER_PATTERN.fullmatch(config[key]):
            invalid.append(key)
    if len(config["oauth_scope"]) > 512 or _has_control_characters(config["oauth_scope"]):
        invalid.append("oauth_scope")
    if len(config["n2_codigo"]) > MAX_RITM_LENGTH or _has_control_characters(config["n2_codigo"]):
        invalid.append("n2_codigo")
    if invalid:
        fields = ",".join(invalid)
        logger.error("databricks_configuration_invalid fields=%s", fields)
        invalid_names = ", ".join(CONFIG_ENV_NAMES[key] for key in invalid)
        raise HTTPException(
            status_code=503,
            detail=f"Formato inválido nas variáveis: {invalid_names}.",
            headers={"X-Diagnostic-Code": "DATABRICKS_CONFIG_INVALID"},
        )
    return config


def _has_control_characters(value: str) -> bool:
    return any(ord(character) <= 0x1F or 0x7F <= ord(character) <= 0x9F for character in value)


def _normalize_ritm(value: str | None) -> str | None:
    ritm = value.strip() if value else ""
    if not ritm:
        return None
    if len(ritm) > MAX_RITM_LENGTH or _has_control_characters(ritm):
        raise HTTPException(
            status_code=422,
            detail=f"O RITM deve ter no máximo {MAX_RITM_LENGTH} caracteres imprimíveis.",
        )
    return ritm


async def get_first_ten_records(ritm_input: str | None = None) -> dict[str, Any]:
    config = _configuration()
    ritm = _normalize_ritm(ritm_input)
    warehouse_id = config["http_path"].rsplit("/", 1)[-1]

    stage = "entra_token"
    async with httpx.AsyncClient(timeout=httpx.Timeout(65, connect=10)) as client:
        try:
            logger.info("databricks_stage_started stage=%s", stage)
            token_response = await client.post(
                f"https://login.microsoftonline.com/{config['tenant_id']}/oauth2/v2.0/token",
                data={
                    "client_id": config["client_id"],
                    "client_secret": config["client_secret"],
                    "scope": config["oauth_scope"],
                    "grant_type": "client_credentials",
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            if not token_response.is_success:
                logger.error(
                    "databricks_token_request_failed stage=%s status=%s",
                    stage,
                    token_response.status_code,
                )
                raise HTTPException(
                    status_code=502,
                    detail="O Entra ID não autorizou a conexão com o Databricks. Verifique as credenciais do backend.",
                    headers={"X-Diagnostic-Code": "ENTRA_TOKEN_REJECTED"},
                )
            token_payload = token_response.json()
            access_token = (
                token_payload.get("access_token") if isinstance(token_payload, dict) else None
            )
            if not isinstance(access_token, str) or not access_token:
                logger.error("databricks_token_response_invalid")
                raise HTTPException(
                    status_code=502,
                    detail="O Entra ID não retornou um token de acesso para o Databricks.",
                    headers={"X-Diagnostic-Code": "ENTRA_TOKEN_INVALID_RESPONSE"},
                )

            logger.info("databricks_stage_succeeded stage=%s", stage)
            stage = "sql_statement"
            logger.info(
                "databricks_stage_started stage=%s ritm_filter_applied=%s",
                stage,
                bool(ritm),
            )
            ritm_filter = (
        " AND UPPER(TRIM(CAST(ID_CHAMADO_PAI AS STRING))) = UPPER(:ritm)" if ritm else ""
    )
            statement = (
                f"SELECT * FROM `{config['catalog']}`.`{config['schema']}`.`{config['table']}` "
                "WHERE CAT_OPERACIONAL_N2_CODIGO = :n2_codigo"
                f"{ritm_filter} LIMIT {MAX_ROWS}"
            )
            parameters = [{"name": "n2_codigo", "value": config["n2_codigo"], "type": "STRING"}]
            if ritm:
                parameters.append({"name": "ritm", "value": ritm, "type": "STRING"})

            query_response = await client.post(
                f"https://{config['hostname']}/api/2.0/sql/statements",
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Content-Type": "application/json",
                },
                json={
                    "warehouse_id": warehouse_id,
                    "catalog": config["catalog"],
                    "schema": config["schema"],
                    "statement": statement,
                    "parameters": parameters,
                    "wait_timeout": "50s",
                    "on_wait_timeout": "CANCEL",
                    "disposition": "INLINE",
                    "format": "JSON_ARRAY",
                },
            )
        except HTTPException:
            raise
        except httpx.TimeoutException as error:
            logger.error(
                "databricks_request_timed_out stage=%s error_type=%s",
                stage,
                type(error).__name__,
            )
            raise HTTPException(
                status_code=504,
                detail="A conexão com o Databricks excedeu o tempo limite.",
                headers={"X-Diagnostic-Code": "DATABRICKS_REQUEST_TIMEOUT"},
            ) from error

        except httpx.RequestError as error:
            logger.error(
                "databricks_request_failed stage=%s error_type=%s",
                stage,
                type(error).__name__,
            )
            raise HTTPException(
                status_code=502,
                detail="Não foi possível conectar ao Entra ID ou ao Databricks.",
                headers={"X-Diagnostic-Code": "DATABRICKS_REQUEST_FAILED"},
            ) from error

    if not query_response.is_success:
        status = query_response.status_code
        logger.error("databricks_statement_failed stage=sql_statement status=%s", status)
        if status == 401:
            detail = "O Databricks não aceitou o token do Entra ID."
        elif status == 403:
            detail = (
                "O Service Principal não tem permissão para consultar o SQL Warehouse ou a tabela."
            )
        elif status == 429:
            detail = "O SQL Warehouse está ocupado. Tente novamente em instantes."
        elif status in {400, 404}:
            detail = (
                "O Databricks não encontrou o Warehouse, catálogo, schema ou tabela configurados."
            )
        else:
            detail = "O Databricks não conseguiu executar a consulta."
        raise HTTPException(
            status_code=502,
            detail=detail,
            headers={"X-Diagnostic-Code": "DATABRICKS_SQL_STATEMENT_FAILED"},
        )

    logger.info(
        "databricks_stage_succeeded stage=sql_statement status=%s",
        query_response.status_code,
    )
    try:
        payload = query_response.json()
    except ValueError as error:
        logger.error("databricks_statement_response_invalid")
        raise HTTPException(
            status_code=502,
            detail="O Databricks retornou uma resposta inválida.",
            headers={"X-Diagnostic-Code": "DATABRICKS_RESPONSE_INVALID"},
        ) from error

    state = payload.get("status", {}).get("state") if isinstance(payload, dict) else None
    if state != "SUCCEEDED":
        error_code = (
            payload.get("status", {}).get("error", {}).get("error_code")
            if isinstance(payload, dict)
            else None
        )
        logger.error("databricks_statement_incomplete state=%s error_code=%s", state, error_code)
        if state in {"CANCELED", "CANCELLED"}:
            detail = "A consulta excedeu o tempo de espera de 50 segundos."
        elif error_code == "PERMISSION_DENIED":
            detail = (
                "O Service Principal não tem permissão para consultar o SQL Warehouse ou a tabela."
            )
        else:
            detail = "O Databricks não concluiu a consulta. Verifique o estado do SQL Warehouse."
        raise HTTPException(
            status_code=502,
            detail=detail,
            headers={"X-Diagnostic-Code": "DATABRICKS_STATEMENT_INCOMPLETE"},
        )

    manifest = payload.get("manifest") or {}
    result = payload.get("result") or {}
    schema = manifest.get("schema") or {}
    columns = [
        column.get("name", "").strip()
        for column in schema.get("columns", [])
        if isinstance(column, dict)
        and isinstance(column.get("name"), str)
        and column["name"].strip()
    ]
    rows = [row for row in (result.get("data_array") or [])[:MAX_ROWS] if isinstance(row, list)]
    column_count = max([len(columns), *(len(row) for row in rows)], default=0)
    columns = [
        columns[index] if index < len(columns) else f"Coluna {index + 1}"
        for index in range(column_count)
    ]
    return {"ok": True, "columns": columns, "rows": rows}
