import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.dependencies import get_current_user
from app.db.session import get_session
from app.main import app
from app.modules.projects import controller as projects_controller
from app.modules.projects.models import ProjectViewPresence
from app.modules.projects.repository import ProjectViewPresenceRepository


@pytest.mark.asyncio
async def test_project_presence_lists_other_viewers_and_leave_removes_them():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(ProjectViewPresence.__table__.create)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with session_factory() as session:
            repository = ProjectViewPresenceRepository(session)
            my_client = "10000000-0000-4000-8000-000000000001"
            other_client = "20000000-0000-4000-8000-000000000002"
            assert await repository.heartbeat(
                project_id="project-1", actor_id="ANL1", actor_key="ANL1",
                actor_name="Analista Um", client_id=my_client,
            ) == []
            await repository.heartbeat(
                project_id="project-1", actor_id="ANL2", actor_key="ANL2",
                actor_name="Analista Dois", client_id=other_client,
            )
            assert await repository.heartbeat(
                project_id="project-1", actor_id="ANL1", actor_key="ANL1",
                actor_name="Analista Um", client_id=my_client,
            ) == [{"key": "ANL2", "name": "Analista Dois"}]
            await repository.leave(
                project_id="project-1", actor_id="ANL2", client_id=other_client,
            )
            assert await repository.heartbeat(
                project_id="project-1", actor_id="ANL1", actor_key="ANL1",
                actor_name="Analista Um", client_id=my_client,
            ) == []
    finally:
        await engine.dispose()


def test_project_presence_routes_require_project_access(monkeypatch):
    calls = []

    class FakeProjectService:
        async def get_project(self, project_id):
            return object()

        async def can_view(self, project_id, user_id, role):
            return role == "analista" and user_id == "technical-id"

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

    async def provide_service():
        return FakeProjectService()

    monkeypatch.setattr(projects_controller, "ProjectViewPresenceRepository", FakePresenceRepository)
    app.dependency_overrides[get_current_user] = provide_analyst
    app.dependency_overrides[get_session] = provide_session
    app.dependency_overrides[projects_controller.get_service] = provide_service
    client_id = "10000000-0000-4000-8000-000000000001"
    try:
        with TestClient(app) as client:
            heartbeat = client.post(
                "/api/projects/project-1/presence/heartbeat",
                json={"client_id": client_id},
            )
            leave = client.delete(
                f"/api/projects/project-1/presence/{client_id}"
            )
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_session, None)
        app.dependency_overrides.pop(projects_controller.get_service, None)

    assert heartbeat.status_code == 200
    assert heartbeat.json() == {"analysts": [{"key": "ANL2", "name": "Analista Dois"}]}
    assert leave.status_code == 204
    assert calls[0][1]["actor_id"] == "ANL1"
    assert calls[0][1]["project_id"] == "project-1"
    assert calls[1][1] == {
        "project_id": "project-1",
        "actor_id": "ANL1",
        "client_id": client_id,
    }


def test_project_presence_heartbeat_denies_users_without_project_access():
    class DeniedProjectService:
        async def get_project(self, project_id):
            return object()

        async def can_view(self, project_id, user_id, role):
            return False

    async def provide_analyst():
        return {"cav4_user_id": "ANL1", "role": "analista", "user_id": "ANL1"}

    async def provide_service():
        return DeniedProjectService()

    async def provide_session():
        yield object()

    app.dependency_overrides[get_current_user] = provide_analyst
    app.dependency_overrides[get_session] = provide_session
    app.dependency_overrides[projects_controller.get_service] = provide_service
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/projects/project-1/presence/heartbeat",
                json={"client_id": "10000000-0000-4000-8000-000000000001"},
            )
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_session, None)
        app.dependency_overrides.pop(projects_controller.get_service, None)

    assert response.status_code == 403
