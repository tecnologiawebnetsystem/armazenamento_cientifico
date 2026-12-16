import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.main import app
from app.modules.databricks import controller
from app.modules.databricks.service import (
    _build_safe_statement,
    _configuration,
    _normalize_ritm,
    get_databricks_records,
    get_pending_ritms_page,
    get_ritms_by_number,
)


def test_databricks_route_requires_a_session():
    with TestClient(app) as client:
        response = client.get("/api/databricks/records")

    assert response.status_code == 401
    assert response.headers.get("x-request-id")


def test_databricks_route_rejects_unauthorized_role(monkeypatch):
    async def provide_responsavel():
        return {"id": "user-1", "role": "responsavel"}

    async def should_not_query(_ritm=None):
        raise AssertionError("consulta não deveria ser executada")

    monkeypatch.setattr(controller, "get_databricks_records", should_not_query)
    app.dependency_overrides[get_current_user] = provide_responsavel
    try:
        with TestClient(app) as client:
            response = client.get("/api/databricks/records")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 403


def test_databricks_route_returns_records_for_analyst(monkeypatch):
    async def provide_analista():
        return {"id": "user-1", "role": "analista"}

    async def return_records(ritm=None):
        assert ritm == "RITM12345"
        return {"ok": True, "columns": ["IDENTIFICADOR_PAI"], "rows": [["RITM12345"]]}

    monkeypatch.setattr(controller, "get_databricks_records", return_records)
    app.dependency_overrides[get_current_user] = provide_analista
    try:
        with TestClient(app) as client:
            response = client.get("/api/databricks/records?ritm=RITM12345")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 200
    assert response.json() == {
        "ok": True,
        "columns": ["IDENTIFICADOR_PAI"],
        "rows": [["RITM12345"]],
        "sql": "",
    }


def test_databricks_missing_configuration_logs_only_missing_names(monkeypatch, caplog):
    monkeypatch.setattr(settings, "databricks_tenant_id_aida", "")
    monkeypatch.setattr(settings, "databricks_client_secret_aida", "do-not-log-this-value")

    with pytest.raises(HTTPException) as error:
        _configuration()

    assert error.value.status_code == 503
    assert "databricks_configuration_missing" in caplog.text
    assert "DATABRICKS_TENANT_ID_AIDA" in caplog.text
    assert "do-not-log-this-value" not in caplog.text
    assert "DATABRICKS_TENANT_ID_AIDA" in error.value.detail
    assert error.value.headers["X-Diagnostic-Code"] == "DATABRICKS_CONFIG_MISSING"


def test_databricks_query_route_returns_records_for_analyst(monkeypatch):
    async def provide_analista():
        return {"id": "user-1", "role": "analista"}

    async def return_records(ritm=None, sql=None):
        assert ritm == "RITM12345"
        assert sql == "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados` LIMIT 20"
        return {
            "ok": True,
            "columns": ["IDENTIFICADOR_PAI"],
            "rows": [["RITM12345"]],
            "sql": sql,
        }

    monkeypatch.setattr(controller, "get_databricks_records", return_records)
    app.dependency_overrides[get_current_user] = provide_analista
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/databricks/query",
                json={
                    "sql": "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados` LIMIT 20",
                    "ritm": "RITM12345",
                },
            )
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 200
    assert response.json()["rows"] == [["RITM12345"]]
    assert response.json()["sql"].endswith("LIMIT 20")


def test_databricks_query_route_rejects_unauthorized_role(monkeypatch):
    async def provide_responsavel():
        return {"id": "user-1", "role": "responsavel"}

    async def should_not_query(*_args, **_kwargs):
        raise AssertionError("consulta não deveria ser executada")

    monkeypatch.setattr(controller, "get_databricks_records", should_not_query)
    app.dependency_overrides[get_current_user] = provide_responsavel
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/databricks/query",
                json={"sql": "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados`"},
            )
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 403


def test_databricks_route_returns_safe_diagnostic_headers(monkeypatch):
    async def provide_analista():
        return {"id": "user-1", "role": "analista"}

    monkeypatch.setattr(settings, "databricks_tenant_id_aida", "")
    app.dependency_overrides[get_current_user] = provide_analista
    try:
        with TestClient(app) as client:
            response = client.get("/api/databricks/records")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 503
    assert response.headers.get("x-request-id")
    assert response.headers["x-diagnostic-code"] == "DATABRICKS_CONFIG_MISSING"
    assert "DATABRICKS_TENANT_ID_AIDA" in response.json()["detail"]


def test_databricks_invalid_hostname_reports_only_variable_name(monkeypatch, caplog):
    monkeypatch.setattr(
        settings, "databricks_tenant_id_aida", "5b6f6241-9a57-4be4-8e50-1dfa72e79a57"
    )
    monkeypatch.setattr(
        settings, "databricks_server_hostname_aida", "'adb-test.azuredatabricks.net"
    )
    monkeypatch.setattr(settings, "databricks_http_path_aida", "/sql/1.0/warehouses/warehouse-1")
    monkeypatch.setattr(settings, "databricks_catalog_aida", "catalog_prd")
    monkeypatch.setattr(settings, "databricks_schema_aida", "itsm_consumo")
    monkeypatch.setattr(settings, "databricks_table_aida", "vw_itsm_chamados")
    monkeypatch.setattr(settings, "databricks_n2_codigo", "n2-code")
    monkeypatch.setattr(settings, "databricks_client_id_aida", "test-client-id")
    monkeypatch.setattr(settings, "databricks_client_secret_aida", "test-client-secret")
    monkeypatch.setattr(settings, "databricks_oauth_scope", "scope-test")

    with pytest.raises(HTTPException) as error:
        _configuration()

    assert error.value.status_code == 503
    assert "DATABRICKS_SERVER_HOSTNAME_AIDA" in error.value.detail
    assert error.value.headers["X-Diagnostic-Code"] == "DATABRICKS_CONFIG_INVALID"
    assert "adb-test.azuredatabricks.net" not in caplog.text


def test_databricks_ritm_rejects_control_characters():
    with pytest.raises(HTTPException) as error:
        _normalize_ritm("RITM\n12345")

    assert error.value.status_code == 422


@pytest.mark.asyncio
async def test_databricks_query_uses_backend_settings_and_parameterized_ritm(monkeypatch):
    monkeypatch.setattr(
        settings, "databricks_tenant_id_aida", "5b6f6241-9a57-4be4-8e50-1dfa72e79a57"
    )
    monkeypatch.setattr(
        settings, "databricks_server_hostname_aida", "adb-123456789.azuredatabricks.net"
    )
    monkeypatch.setattr(settings, "databricks_http_path_aida", "/sql/1.0/warehouses/warehouse-1")
    monkeypatch.setattr(settings, "databricks_catalog_aida", "catalog_prd")
    monkeypatch.setattr(settings, "databricks_schema_aida", "itsm_consumo")
    monkeypatch.setattr(settings, "databricks_table_aida", "vw_itsm_chamados")
    monkeypatch.setattr(settings, "databricks_n2_codigo", "n2-code")
    monkeypatch.setattr(settings, "databricks_client_id_aida", "test-client-id")
    monkeypatch.setattr(settings, "databricks_client_secret_aida", "test-client-secret")
    monkeypatch.setattr(settings, "databricks_oauth_scope", "scope-test")

    class Response:
        status_code = 200
        is_success = True

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return self.payload

    calls = []

    class Client:
        def __init__(self, **kwargs):
            assert kwargs["timeout"].read == 65

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def post(self, url, **kwargs):
            calls.append((url, kwargs))
            if len(calls) == 1:
                return Response({"access_token": "test-access-token"})
            return Response(
                {
                    "status": {"state": "SUCCEEDED"},
                    "manifest": {"schema": {"columns": [{"name": "IDENTIFICADOR_PAI"}]}},
                    "result": {"data_array": [["RITM12345"]]},
                }
            )

    monkeypatch.setattr("app.modules.databricks.service.httpx.AsyncClient", Client)

    result = await get_databricks_records("RITM12345")

    assert result["ok"] is True
    assert result["columns"] == ["IDENTIFICADOR_PAI"]
    assert result["rows"] == [["RITM12345"]]
    assert "WHERE" not in result["sql"]
    assert result["sql"].endswith("LIMIT 20")
    assert calls[0][1]["data"]["scope"] == "scope-test"
    statement_call = calls[1]
    assert statement_call[0] == "https://adb-123456789.azuredatabricks.net/api/2.0/sql/statements"
    assert (
        "UPPER(TRIM(CAST(`IDENTIFICADOR_PAI` AS STRING))) = UPPER(:ritm)"
        in statement_call[1]["json"]["statement"]
    )
    assert "RITM12345" not in statement_call[1]["json"]["statement"]
    assert statement_call[1]["json"]["parameters"][-1] == {
        "name": "ritm",
        "value": "RITM12345",
        "type": "STRING",
    }


@pytest.mark.asyncio
async def test_pending_ritm_page_returns_at_most_fifteen_and_detects_next_page(monkeypatch):
    async def return_records(_ritm=None, sql_input=None):
        assert "WHERE IDENTIFICADOR_PAI IS NOT NULL" in sql_input
        assert "Status <> 'Closed Complete'" not in sql_input
        statement, parameters, _ = _build_safe_statement(
            {
                "catalog": "catalog_prd",
                "schema": "itsm_consumo",
                "table": "vw_itsm_chamados",
                "n2_codigo": "n2-code",
            },
            sql_input,
            None,
        )
        assert "ORDER BY `Data_registro` DESC, `IDENTIFICADOR_PAI` ASC" in statement
        assert [parameter["value"] for parameter in parameters] == ["n2-code", ""]
        assert "AND IDENTIFICADOR_PAI <> ''" in sql_input
        assert "ORDER BY Data_registro DESC, IDENTIFICADOR_PAI ASC LIMIT 16 OFFSET 15" in sql_input
        return {
            "ok": True,
            "columns": ["IDENTIFICADOR_PAI", "Status"],
            "rows": [[f"RITM{index:05d}", "Em andamento"] for index in range(16)],
            "sql": sql_input,
        }

    monkeypatch.setattr(
        "app.modules.databricks.service._configuration",
        lambda: {
            "catalog": "catalog_prd",
            "schema": "itsm_consumo",
            "table": "vw_itsm_chamados",
            "n2_codigo": "n2-code",
        },
    )
    monkeypatch.setattr(
        "app.modules.databricks.service.get_databricks_records", return_records
    )

    page = await get_pending_ritms_page(2)

    assert page["page"] == 2
    assert page["limit"] == 15
    assert page["hasNext"] is True
    assert len(page["items"]) == 15
    assert page["items"][0]["IDENTIFICADOR_PAI"] == "RITM00000"


@pytest.mark.asyncio
async def test_pending_ritm_page_filters_any_allowed_status_across_pages(monkeypatch):
    async def return_records(_ritm=None, sql_input=None):
        assert "AND Status = 'Closed Complete'" in sql_input
        statement, parameters, _ = _build_safe_statement(
            {
                "catalog": "catalog_prd",
                "schema": "itsm_consumo",
                "table": "vw_itsm_chamados",
                "n2_codigo": "n2-code",
            },
            sql_input,
            None,
        )
        assert "`Status` = :filter_1" in statement
        assert [parameter["value"] for parameter in parameters] == [
            "n2-code",
            "",
            "Closed Complete",
        ]
        assert "ORDER BY `Data_registro` DESC, `IDENTIFICADOR_PAI` ASC" in statement
        return {
            "ok": True,
            "columns": ["IDENTIFICADOR_PAI", "Status"],
            "rows": [["RITM3607338", "Closed Complete"]],
            "sql": sql_input,
        }

    monkeypatch.setattr(
        "app.modules.databricks.service._configuration",
        lambda: {
            "catalog": "catalog_prd",
            "schema": "itsm_consumo",
            "table": "vw_itsm_chamados",
            "n2_codigo": "n2-code",
        },
    )
    monkeypatch.setattr(
        "app.modules.databricks.service.get_databricks_records", return_records
    )

    page = await get_pending_ritms_page(1, "Closed Complete")

    assert page["items"] == [{
        "IDENTIFICADOR_PAI": "RITM3607338",
        "Status": "Closed Complete",
        "Atendente": None,
        "cat_operacional_n2": None,
        "cat_operacional_n3": None,
        "mesa_atendimento": None,
        "motivo_cancelamento": None,
        "impacto": None,
        "data_atualizacao": None,
        "data_registro": None,
        "dados_formulario": None,
        "notas_de_trabalho": None,
    }]
    assert page["hasNext"] is False


@pytest.mark.asyncio
async def test_pending_ritm_page_rejects_unknown_status():
    with pytest.raises(HTTPException) as error:
        await get_pending_ritms_page(1, "Closed Complete' OR 1=1 --")

    assert error.value.status_code == 422


@pytest.mark.asyncio
async def test_manual_ritm_search_returns_all_statuses_for_parent_identifier(monkeypatch):
    async def return_records(ritm_input=None, sql_input=None):
        assert ritm_input == "RITM12345"
        assert "IDENTIFICADOR_PAI IS NOT NULL" in sql_input
        assert "ORDER BY Data_registro DESC, IDENTIFICADOR_PAI ASC LIMIT 100" in sql_input
        return {
            "ok": True,
            "columns": ["IDENTIFICADOR_PAI", "Status", "Atendente"],
            "rows": [
                ["RITM12345", "Pending", "Analista"],
                ["RITM12345", "Closed Complete", "Analista"],
            ],
            "sql": sql_input,
        }

    monkeypatch.setattr(
        "app.modules.databricks.service._configuration",
        lambda: {
            "catalog": "catalog_prd",
            "schema": "itsm_consumo",
            "table": "vw_itsm_chamados",
            "n2_codigo": "n2-code",
        },
    )
    monkeypatch.setattr(
        "app.modules.databricks.service.get_databricks_records", return_records
    )

    records = await get_ritms_by_number("RITM12345")

    assert [record["Status"] for record in records] == ["Pending", "Closed Complete"]
    assert all(record["IDENTIFICADOR_PAI"] == "RITM12345" for record in records)
    assert records[0]["Atendente"] == "Analista"
    assert records[1]["cat_operacional_n2"] is None


def test_custom_select_is_rewritten_with_mandatory_n2_scope_and_parameters():
    config = {
        "catalog": "catalog_prd",
        "schema": "itsm_consumo",
        "table": "vw_itsm_chamados",
        "n2_codigo": "n2-code",
    }
    sql = (
        "SELECT IDENTIFICADOR_PAI, STATUS FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados`\n"
        "WHERE IDENTIFICADOR_PAI = 'RITM12345' AND STATUS IS NOT NULL\n"
        "ORDER BY IDENTIFICADOR_PAI DESC LIMIT 25 OFFSET 50"
    )

    statement, parameters, display_sql = _build_safe_statement(config, sql, None)

    assert display_sql == sql
    assert statement.startswith(
        "SELECT `IDENTIFICADOR_PAI`, `STATUS` FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados`"
    )
    assert "`CAT_OPERACIONAL_N2_CODIGO` = :n2_codigo" in statement
    assert "`IDENTIFICADOR_PAI` = :filter_0" in statement
    assert "`STATUS` IS NOT NULL" in statement
    assert statement.endswith("ORDER BY `IDENTIFICADOR_PAI` DESC LIMIT 25 OFFSET 50")
    assert parameters == [
        {"name": "n2_codigo", "value": "n2-code", "type": "STRING"},
        {"name": "filter_0", "value": "RITM12345", "type": "STRING"},
    ]


@pytest.mark.parametrize(
    "sql",
    [
        "DELETE FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados`",
        "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados` UNION SELECT * FROM users",
        "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados`; DROP TABLE users",
        "SELECT * FROM `catalog_prd`.`another_schema`.`users`",
        "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados` LIMIT 101",
        "SELECT * FROM `catalog_prd`.`itsm_consumo`.`vw_itsm_chamados` WHERE STATUS = 'x' OR 1 = 1",
    ],
)
def test_custom_query_rejects_unsafe_statements(sql):
    config = {
        "catalog": "catalog_prd",
        "schema": "itsm_consumo",
        "table": "vw_itsm_chamados",
        "n2_codigo": "n2-code",
    }

    with pytest.raises(HTTPException) as error:
        _build_safe_statement(config, sql, None)

    assert error.value.status_code == 422
