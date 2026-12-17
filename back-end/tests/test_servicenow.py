import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.dependencies import get_current_user
from app.core.config import Settings, settings
from app.db.session import get_session
from app.main import app
from app.modules.servicenow import module as servicenow_controller
from app.modules.servicenow.models import ServiceNowRitmPresence
from app.modules.servicenow.module import _presence_identity, _query_actor_key
from app.modules.servicenow.repository import ServiceNowPresenceRepository
from app.modules.servicenow.service import _resolve_status, query_ritm, update_ritm_status


def test_query_actor_prefers_cav4_key_over_technical_user_id():
    assert _query_actor_key({"cav4_user_id": "CHAVE-CAV4", "user_login": "LOGIN", "user_id": "user-uuid"}) == "CHAVE-CAV4"
    assert _query_actor_key({"user_login": "LOGIN", "user_id": "user-uuid"}) == "LOGIN"


def test_presence_identity_comes_from_authenticated_user():
    assert _presence_identity({
        "cav4_user_id": "CHAVE-CAV4",
        "nome": "Analista Teste",
        "user_id": "user-uuid",
    }) == ("CHAVE-CAV4", "CHAVE-CAV4", "Analista Teste")


def test_presence_routes_use_authenticated_analyst_identity(monkeypatch):
    calls = []

    class FakePresenceRepository:
        def __init__(self, session):
            assert session is not None

        async def heartbeat(self, **kwargs):
            calls.append(("heartbeat", kwargs))
            return [{"key": "ANL2", "name": "Analista Dois"}]

        async def leave(self, **kwargs):
            calls.append(("leave", kwargs))

    async def provide_analyst():
        return {
            "cav4_user_id": "ANL1",
            "nome": "Analista Um",
            "role": "analista",
            "user_id": "technical-id",
        }

    async def provide_session():
        yield object()

    monkeypatch.setattr(
        servicenow_controller,
        "ServiceNowPresenceRepository",
        FakePresenceRepository,
    )
    app.dependency_overrides[get_current_user] = provide_analyst
    app.dependency_overrides[get_session] = provide_session
    client_id = "10000000-0000-4000-8000-000000000001"
    try:
        with TestClient(app) as client:
            heartbeat = client.post(
                "/api/servicenow/ritms/ritm12345/presence/heartbeat",
                json={"client_id": client_id},
            )
            leave = client.delete(
                f"/api/servicenow/ritms/RITM12345/presence/{client_id}"
            )
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_session, None)

    assert heartbeat.status_code == 200
    assert heartbeat.json() == {"analysts": [{"key": "ANL2", "name": "Analista Dois"}]}
    assert leave.status_code == 204
    assert calls[0][1]["actor_id"] == "ANL1"
    assert calls[0][1]["actor_key"] == "ANL1"
    assert calls[0][1]["client_id"] == client_id
    assert calls[1][1] == {
        "ritm_number": "RITM12345",
        "actor_id": "ANL1",
        "client_id": client_id,
    }


@pytest.mark.asyncio
async def test_presence_heartbeat_lists_other_active_analysts_and_leave_removes_them():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(ServiceNowRitmPresence.__table__.create)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with session_factory() as session:
            repository = ServiceNowPresenceRepository(session)
            my_client = "10000000-0000-4000-8000-000000000001"
            other_client = "20000000-0000-4000-8000-000000000002"
            assert await repository.heartbeat(
                ritm_number="RITM12345", actor_id="ANL1", actor_key="ANL1",
                actor_name="Analista Um", client_id=my_client,
            ) == []
            await repository.heartbeat(
                ritm_number="RITM12345", actor_id="ANL2", actor_key="ANL2",
                actor_name="Analista Dois", client_id=other_client,
            )
            assert await repository.heartbeat(
                ritm_number="RITM12345", actor_id="ANL1", actor_key="ANL1",
                actor_name="Analista Um", client_id=my_client,
            ) == [{"key": "ANL2", "name": "Analista Dois"}]
            await repository.leave(
                ritm_number="RITM12345", actor_id="ANL2", client_id=other_client,
            )
            assert await repository.heartbeat(
                ritm_number="RITM12345", actor_id="ANL1", actor_key="ANL1",
                actor_name="Analista Um", client_id=my_client,
            ) == []
    finally:
        await engine.dispose()


def test_blank_servicenow_timeout_uses_default_when_not_configured():
    configured = Settings.model_validate(
        {
            "RDS_AURORA_POSTGRES_URL": "sqlite+aiosqlite:///:memory:",
            "servicenow_timeout_seconds": "",
        }
    )

    assert configured.servicenow_timeout_seconds == 20
    assert configured.servicenow_api_base_url == ""
    assert configured.servicenow_api_token == ""


def test_status_requires_an_approved_mapping(monkeypatch):
    monkeypatch.setattr(settings, "servicenow_status_map_json", "")

    with pytest.raises(HTTPException) as error:
        _resolve_status("Concluído")

    assert error.value.status_code == 503


def test_status_uses_configured_sigac_mapping(monkeypatch):
    monkeypatch.setattr(
        settings,
        "servicenow_status_map_json",
        '{"RITM:Concluído":"<status SIGAC aprovado>"}',
    )

    assert _resolve_status("Concluído") == "<status SIGAC aprovado>"


def test_pending_ritm_get_returns_paginated_records_for_analyst(monkeypatch):
    async def provide_analista():
        return {"id": "user-1", "role": "analista"}

    async def return_page(page, status):
        assert page == 2
        assert status == "Closed Complete"
        return {
            "items": [{"IDENTIFICADOR_PAI": "RITM12345", "Status": "Em andamento"}],
            "page": page,
            "limit": 15,
            "hasNext": False,
        }

    monkeypatch.setattr(servicenow_controller, "get_pending_ritms_page", return_page)
    app.dependency_overrides[get_current_user] = provide_analista
    try:
        with TestClient(app) as client:
            response = client.get("/api/servicenow/ritms/pending?page=2&status=Closed%20Complete")
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 200
    assert response.json()["page"] == 2
    assert response.json()["limit"] == 15
    assert response.json()["hasNext"] is False
    assert response.json()["items"][0]["IDENTIFICADOR_PAI"] == "RITM12345"


@pytest.mark.asyncio
async def test_update_ritm_status_returns_clear_error_when_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "servicenow_api_base_url", "")
    monkeypatch.setattr(settings, "servicenow_api_token", "")

    with pytest.raises(HTTPException) as error:
        await update_ritm_status("RITM0012345", "Concluído")

    assert error.value.status_code == 503
    assert error.value.detail == "Integração SIGAC não configurada."


@pytest.mark.asyncio
async def test_update_ritm_status_sends_authenticated_request(monkeypatch):
    monkeypatch.setattr(settings, "servicenow_api_base_url", "https://sigac.example")
    monkeypatch.setattr(settings, "servicenow_api_token", "secret-token")
    monkeypatch.setattr(
        settings,
        "servicenow_status_map_json",
        '{"RITM:Concluído":"<status SIGAC aprovado>"}',
    )

    class Response:
        status_code = 204

    class Client:
        def __init__(self, **kwargs):
            assert kwargs["timeout"] == settings.servicenow_timeout_seconds

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def put(self, url, **kwargs):
            assert url == "https://sigac.example/ti/itsm/v1/itsm-chamados/chamados/ref/RITM0012345/status"
            assert kwargs["json"] == {"status": "<status SIGAC aprovado>"}
            assert kwargs["headers"]["Authorization"] == "Bearer secret-token"
            return Response()

    monkeypatch.setattr("app.modules.servicenow.service.httpx.AsyncClient", Client)

    result = await update_ritm_status("ritm0012345", "Concluído")

    assert result["status"] == "Concluído"
    assert result["message"] == "Status do RITM RITM0012345 atualizado no SIGAC."
    assert result["updatedAt"]


@pytest.mark.asyncio
async def test_update_ritm_status_requires_https_in_production(monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "servicenow_api_base_url", "http://sigac.example")
    monkeypatch.setattr(settings, "servicenow_api_token", "secret-token")
    monkeypatch.setattr(
        settings,
        "servicenow_status_map_json",
        '{"RITM:Concluído":"status-aprovado"}',
    )

    with pytest.raises(HTTPException) as error:
        await update_ritm_status("RITM0012345", "Concluído")

    assert error.value.status_code == 503


@pytest.mark.asyncio
async def test_update_ritm_status_rejects_invalid_reference_before_network(monkeypatch):
    monkeypatch.setattr(settings, "servicenow_api_base_url", "https://sigac.example")
    monkeypatch.setattr(settings, "servicenow_api_token", "secret-token")

    with pytest.raises(HTTPException) as error:
        await update_ritm_status("not-a-ritm", "Concluído")

    assert error.value.status_code == 422


@pytest.mark.asyncio
async def test_query_ritm_returns_all_records_for_parent_identifier(monkeypatch):
    async def return_records(ritm_number):
        assert ritm_number == "RITM0012345"
        return [
            {"IDENTIFICADOR_PAI": ritm_number, "Status": "Pending"},
            {"IDENTIFICADOR_PAI": ritm_number, "Status": "Closed Complete"},
        ]

    monkeypatch.setattr(
        "app.modules.servicenow.service.get_ritms_by_number", return_records
    )

    result = await query_ritm("ritm0012345")

    assert result == [
        {"IDENTIFICADOR_PAI": "RITM0012345", "Status": "Pending"},
        {"IDENTIFICADOR_PAI": "RITM0012345", "Status": "Closed Complete"},
    ]


@pytest.mark.asyncio
async def test_query_rejects_invalid_ritm_before_provider_access():
    with pytest.raises(HTTPException) as error:
        await query_ritm("not-a-ritm")

    assert error.value.status_code == 422
