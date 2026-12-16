import logging
import re
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import settings

logger = logging.getLogger(__name__)
DEFAULT_ROWS = 20
MAX_ROWS = 100
MAX_OFFSET = 1_000_000
PENDING_RITM_PAGE_SIZE = 15
PENDING_RITM_STATUSES = {
    "Canceled",
    "Closed Complete",
    "Closed Incomplete",
    "Closed Skipped",
    "Open",
    "Pending",
    "Work in Progress",
}
MAX_RITM_LENGTH = 128
MAX_QUERY_LENGTH = 4000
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


SQL_IDENTIFIER = r"(?:`[A-Za-z_][A-Za-z0-9_]*`|[A-Za-z_][A-Za-z0-9_]*)"
QUERY_PATTERN = re.compile(
    rf"\A\s*SELECT\s+(?P<projection>.+?)\s+FROM\s+"
    rf"(?P<table>{SQL_IDENTIFIER}(?:\s*\.\s*{SQL_IDENTIFIER}){{0,2}})"
    rf"(?:\s+WHERE\s+(?P<where>.*?))?"
    rf"(?:\s+ORDER\s+BY\s+(?P<order>.*?))?"
    rf"(?:\s+LIMIT\s+(?P<limit>\d+))?"
    rf"(?:\s+OFFSET\s+(?P<offset>\d+))?\s*\Z",
    re.IGNORECASE | re.DOTALL,
)
PREDICATE_PATTERN = re.compile(
    rf"\s*(?P<column>{SQL_IDENTIFIER})\s*"
    r"(?:(?P<null_operator>IS\s+(?:NOT\s+)?NULL)|"
    r"(?P<operator><=|>=|<>|!=|=|<|>|LIKE)\s*"
    r"(?P<value>'(?:''|[^'])*'|-?\d+(?:\.\d+)?))",
    re.IGNORECASE,
)
ORDER_FIELD_PATTERN = re.compile(
    rf"\s*(?P<column>{SQL_IDENTIFIER})(?:\s+(?P<direction>ASC|DESC))?\s*\Z",
    re.IGNORECASE,
)


def _unquote_identifier(value: str) -> str:
    value = value.strip()
    return value[1:-1] if value.startswith("`") else value


def _parse_identifier_list(value: str, *, allow_star: bool = False) -> list[str]:
    if allow_star and value.strip() == "*":
        return ["*"]
    identifiers = [item.strip() for item in value.split(",")]
    if not identifiers or any(not re.fullmatch(SQL_IDENTIFIER, item) for item in identifiers):
        raise HTTPException(
            status_code=422,
            detail="Use nomes de colunas simples, separados por vírgula, ou * no SELECT.",
        )
    return [_unquote_identifier(item) for item in identifiers]


def _parse_where_clause(where: str | None) -> tuple[list[str], list[dict[str, str]]]:
    if not where:
        return [], []
    where = where.strip()

    clauses: list[str] = []
    parameters: list[dict[str, str]] = []
    position = 0
    while position < len(where):
        match = PREDICATE_PATTERN.match(where, position)
        if not match:
            raise HTTPException(
                status_code=422,
                detail=(
                    "WHERE aceita apenas comparações simples de coluna e valor, "
                    "unidas por AND. Subconsultas e OR não são aceitos."
                ),
            )

        column = _unquote_identifier(match.group("column"))
        null_operator = match.group("null_operator")
        if null_operator:
            normalized_operator = re.sub(r"\s+", " ", null_operator.upper())
            clauses.append(f"`{column}` {normalized_operator}")
        else:
            operator = match.group("operator").upper()
            value = match.group("value")
            if value.startswith("'"):
                parameter_name = f"filter_{len(parameters)}"
                parameter_value = value[1:-1].replace("''", "'")
                parameters.append(
                    {"name": parameter_name, "value": parameter_value, "type": "STRING"}
                )
                clauses.append(f"`{column}` {operator} :{parameter_name}")
            else:
                clauses.append(f"`{column}` {operator} {value}")

        position = match.end()
        if position == len(where):
            break
        conjunction = re.match(r"\s+AND\s+", where[position:], re.IGNORECASE)
        if not conjunction:
            raise HTTPException(
                status_code=422,
                detail="WHERE aceita somente condições unidas por AND.",
            )
        position += conjunction.end()

    return clauses, parameters


def _build_safe_statement(
    config: dict[str, str], sql_input: str | None, ritm: str | None
) -> tuple[str, list[dict[str, str]], str]:
    if sql_input is None:
        display_sql = (
            f"SELECT *\nFROM `{config['catalog']}`.`{config['schema']}`.`{config['table']}`"
            f"\nLIMIT {DEFAULT_ROWS}"
        )
    else:
        display_sql = sql_input.strip()

    if (
        not display_sql
        or len(display_sql) > MAX_QUERY_LENGTH
        or _has_control_characters(
            display_sql.replace("\n", "").replace("\r", "").replace("\t", "")
        )
        or any(marker in display_sql for marker in (";", "--", "/*", "*/"))
    ):
        raise HTTPException(
            status_code=422,
            detail="Informe uma consulta SELECT válida de até 4.000 caracteres, sem comentários ou ponto e vírgula.",
        )

    query_match = QUERY_PATTERN.fullmatch(display_sql)
    if not query_match:
        raise HTTPException(
            status_code=422,
            detail=(
                "A consulta deve ser um SELECT simples da tabela configurada. "
                "São aceitos WHERE, ORDER BY, LIMIT e OFFSET; comandos de escrita, joins e subconsultas não são permitidos."
            ),
        )

    configured_table = [config["catalog"], config["schema"], config["table"]]
    requested_table = [
        _unquote_identifier(part) for part in re.split(r"\s*\.\s*", query_match.group("table"))
    ]
    if [part.casefold() for part in requested_table] != [
        part.casefold() for part in configured_table
    ]:
        raise HTTPException(
            status_code=422,
            detail="A consulta só pode acessar a tabela SIGAC configurada no backend.",
        )

    projection = _parse_identifier_list(query_match.group("projection"), allow_star=True)
    select_sql = "*" if projection == ["*"] else ", ".join(f"`{column}`" for column in projection)
    where_clauses, filter_parameters = _parse_where_clause(query_match.group("where"))
    if ritm:
        where_clauses.append("UPPER(TRIM(CAST(`IDENTIFICADOR_PAI` AS STRING))) = UPPER(:ritm)")

    order_sql = ""
    if query_match.group("order"):
        order_fields = []
        for item in query_match.group("order").split(","):
            order_match = ORDER_FIELD_PATTERN.fullmatch(item)
            if not order_match:
                raise HTTPException(
                    status_code=422,
                    detail="ORDER BY aceita apenas nomes de coluna e direção ASC ou DESC.",
                )
            column = _unquote_identifier(order_match.group("column"))
            direction = (order_match.group("direction") or "ASC").upper()
            order_fields.append(f"`{column}` {direction}")
        order_sql = f" ORDER BY {', '.join(order_fields)}"

    limit = int(query_match.group("limit") or DEFAULT_ROWS)
    if limit < 1 or limit > MAX_ROWS:
        raise HTTPException(
            status_code=422,
            detail=f"LIMIT deve estar entre 1 e {MAX_ROWS} registros.",
        )
    offset = int(query_match.group("offset") or 0)
    if offset > MAX_OFFSET:
        raise HTTPException(
            status_code=422,
            detail=f"OFFSET deve ser menor ou igual a {MAX_OFFSET}.",
        )

    conditions = ["`CAT_OPERACIONAL_N2_CODIGO` = :n2_codigo", *where_clauses]
    offset_sql = f" OFFSET {offset}" if query_match.group("offset") else ""
    statement = (
        f"SELECT {select_sql} FROM `{config['catalog']}`.`{config['schema']}`.`{config['table']}` "
        f"WHERE {' AND '.join(conditions)}{order_sql} LIMIT {limit}{offset_sql}"
    )
    parameters = [
        {"name": "n2_codigo", "value": config["n2_codigo"], "type": "STRING"},
        *filter_parameters,
    ]
    if ritm:
        parameters.append({"name": "ritm", "value": ritm, "type": "STRING"})
    return statement, parameters, display_sql


async def get_databricks_records(
    ritm_input: str | None = None, sql_input: str | None = None
) -> dict[str, Any]:
    config = _configuration()
    ritm = _normalize_ritm(ritm_input)
    statement, parameters, display_sql = _build_safe_statement(config, sql_input, ritm)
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
                "databricks_stage_started stage=%s ritm_filter_applied=%s custom_sql=%s",
                stage,
                bool(ritm),
                sql_input is not None,
            )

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
    return {"ok": True, "columns": columns, "rows": rows, "sql": display_sql}


PENDING_RITM_COLUMNS = (
    "IDENTIFICADOR_PAI",
    "Status",
    "Atendente",
    "cat_operacional_n2",
    "cat_operacional_n3",
    "mesa_atendimento",
    "motivo_cancelamento",
    "impacto",
    "data_atualizacao",
    "data_registro",
    "dados_formulario",
    "notas_de_trabalho",
)


async def get_pending_ritms_page(page: int, status: str | None = None) -> dict[str, Any]:
    if page < 1:
        raise HTTPException(status_code=422, detail="A página deve ser maior ou igual a 1.")
    if status is not None and status not in PENDING_RITM_STATUSES:
        raise HTTPException(status_code=422, detail="O status informado não é válido.")
    offset = (page - 1) * PENDING_RITM_PAGE_SIZE
    if offset > MAX_OFFSET:
        raise HTTPException(status_code=422, detail="A página solicitada excede o limite permitido.")

    config = _configuration()
    projection = ", ".join(PENDING_RITM_COLUMNS)
    status_filter = f"AND Status = '{status}' " if status is not None else ""
    sql = (
        f"SELECT {projection} FROM `{config['catalog']}`.`{config['schema']}`.`{config['table']}` "
        "WHERE IDENTIFICADOR_PAI IS NOT NULL "
        "AND IDENTIFICADOR_PAI <> '' "
        f"{status_filter}"
        "ORDER BY Data_registro DESC, IDENTIFICADOR_PAI ASC "
        f"LIMIT {PENDING_RITM_PAGE_SIZE + 1} OFFSET {offset}"
    )
    result = await get_databricks_records(sql_input=sql)
    columns = {name.casefold(): index for index, name in enumerate(result["columns"])}
    rows = result["rows"]
    has_next = len(rows) > PENDING_RITM_PAGE_SIZE
    items = [
        {
            field: row[columns[field.casefold()]]
            if field.casefold() in columns and columns[field.casefold()] < len(row)
            else None
            for field in PENDING_RITM_COLUMNS
        }
        for row in rows[:PENDING_RITM_PAGE_SIZE]
    ]
    return {
        "items": items,
        "page": page,
        "limit": PENDING_RITM_PAGE_SIZE,
        "hasNext": has_next,
    }


async def get_ritms_by_number(ritm_number: str) -> list[dict[str, Any]]:
    normalized_ritm = _normalize_ritm(ritm_number)
    if normalized_ritm is None:
        return []

    config = _configuration()
    projection = ", ".join(PENDING_RITM_COLUMNS)
    sql = (
        f"SELECT {projection} FROM `{config['catalog']}`.`{config['schema']}`.`{config['table']}` "
        "WHERE IDENTIFICADOR_PAI IS NOT NULL "
        "AND IDENTIFICADOR_PAI <> '' "
        "ORDER BY Data_registro DESC, IDENTIFICADOR_PAI ASC LIMIT 100"
    )
    result = await get_databricks_records(sql_input=sql, ritm_input=normalized_ritm)
    columns = {name.casefold(): index for index, name in enumerate(result["columns"])}
    return [
        {
            field: row[columns[field.casefold()]]
            if field.casefold() in columns and columns[field.casefold()] < len(row)
            else None
            for field in PENDING_RITM_COLUMNS
        }
        for row in result["rows"]
    ]
