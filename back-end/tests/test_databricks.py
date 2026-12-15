import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.main import app
from app.modules.databricks import controller
from app.modules.databricks.service import (
    _configuration,
    _normalize_ritm,
    get_first_ten_records,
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

    monkeypatch.setattr(controller, "get_first_ten_records", should_not_query)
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
        return {"ok": True, "columns": ["ID_CHAMADO_PAI"], "rows": [["RITM12345"]]}

    monkeypatch.setattr(controller, "get_first_ten_records", return_records)
    app.dependency_overrides[get_current_user] = provide_analista
    try:
        with TestClient(app) as client:
            response = client.get("/api/databricks/records?ritm=RITM12345")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 200
    assert response.json() == {
        "ok": True,
        "columns": ["ID_CHAMADO_PAI"],
        "rows": [["RITM12345"]],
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
                    "manifest": {"schema": {"columns": [{"name": "ID_CHAMADO_PAI"}]}},
                    "result": {"data_array": [["RITM12345"]]},
                }
            )

    monkeypatch.setattr("app.modules.databricks.service.httpx.AsyncClient", Client)

    result = await get_first_ten_records("RITM12345")

    assert result == {"ok": True, "columns": ["ID_CHAMADO_PAI"], "rows": [["RITM12345"]]}
    assert calls[0][1]["data"]["scope"] == "scope-test"
    statement_call = calls[1]
    assert statement_call[0] == "https://adb-123456789.azuredatabricks.net/api/2.0/sql/statements"
    assert "UPPER(TRIM(CAST(ID_CHAMADO_PAI AS STRING))) = UPPER(:ritm)" in statement_call[1]["json"]["statement"]
    assert "RITM12345" not in statement_call[1]["json"]["statement"]
    assert statement_call[1]["json"]["parameters"][-1] == {
        "name": "ritm",
        "value": "RITM12345",
        "type": "STRING",
    }
