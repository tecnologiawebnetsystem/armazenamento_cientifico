from datetime import UTC, datetime

import pytest_asyncio
from sqlalchemy import event
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.db.models  # noqa: F401
from app.db.base import Base
from app.modules.catalogs.models import (
    DashboardCard,
    MenuItem,
    MenuPermission,
    Module,
    Permission,
    ProfileModule,
    ProfilePermission,
    ProjectStatus,
    ReportField,
    ReportType,
    ResponsibleArea,
)
from app.modules.platform.repository import PlatformRepository
from app.modules.projects.models import (
    Project,
    ProjectAccessGroup,
    ProjectFolderAccessMember,
    ProjectFolderAccessSnapshot,
    ProjectGroup,
    ProjectMember,
)
from app.modules.users.models import Profile, User

NOW = datetime.now(UTC)


def area(aid: str, name: str) -> ResponsibleArea:
    return ResponsibleArea(id=aid, name=name, prefix=name[:3].upper(), next_number=1, active=True, created_at=NOW, updated_at=NOW)


def profile(pid: str, name: str) -> Profile:
    return Profile(id=pid, name=name, description="", created_at=NOW)


def module(mid: str, name: str, route: str, icon: str, order: int, active: bool = True) -> Module:
    return Module(id=mid, name=name, route=route, icon=icon, display_order=order, active=active)


def menu(mid: str, module_id: str | None, name: str, route: str, icon: str, order: int, active: bool = True, parent_id: str | None = None) -> MenuItem:
    return MenuItem(id=mid, module_id=module_id, parent_id=parent_id, name=name, route=route, icon=icon, display_order=order, active=active)


def permission(pid: str, module_id: str, name: str, active: bool = True) -> Permission:
    return Permission(id=pid, module_id=module_id, name=name, description="", active=active)


def card(cid: str, key: str, title: str, profile_ids: str) -> DashboardCard:
    return DashboardCard(id=cid, key=key, title=title, description="", metric_key=key, route=f"/{key}", profile_ids=profile_ids, display_order=1, active=True)


def status(sid: str, code: str, name: str, allows_edit: bool = False) -> ProjectStatus:
    return ProjectStatus(id=sid, code=code, name=name, color="gray", display_order=1, active=True, allows_edit=allows_edit)


def report_type(rid: str, code: str) -> ReportType:
    return ReportType(id=rid, code=code, name=code, description="", formats="csv", active=True)


def report_field(fid: str, report_code: str, field_key: str) -> ReportField:
    return ReportField(id=fid, report_code=report_code, field_key=field_key, label=field_key, source_key=field_key, display_order=1, active=True)


@pytest_asyncio.fixture
async def session(monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")

    @event.listens_for(engine.sync_engine, "connect")
    def enable_foreign_keys(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    async with maker() as db:
        # Seed de dados para os testes de platform
        db.add_all([
            profile("ADM", "Administrador"), profile("RES", "Responsável"),
            area("redes", "Redes"), area("ti", "TI"),
            module("projetos", "Projetos", "/projetos", "folder", 1),
            module("configuracoes", "Administração", "/configuracoes", "settings", 10),
            module("dashboard", "Dashboard", "/dashboard", "layout-dashboard", 0),
        ])
        await db.flush()
        db.add_all([
            permission("projeto.visualizar", "projetos", "Visualizar área de rede"),
            permission("administracao.modulos", "configuracoes", "Gerenciar módulos"),
            permission("administracao.parametros", "configuracoes", "Gerenciar parâmetros"),
            permission("dashboard.visualizar", "dashboard", "Visualizar Dashboard"),
        ])
        await db.flush()
        db.add_all([
            ProfileModule(profile_id="ADM", module_id="configuracoes", can_view=True),
            ProfileModule(profile_id="RES", module_id="projetos", can_view=True),
            ProfilePermission(profile_id="ADM", permission_id="administracao.modulos", allowed=True),
            ProfilePermission(profile_id="ADM", permission_id="administracao.parametros", allowed=True),
            ProfilePermission(profile_id="RES", permission_id="projeto.visualizar", allowed=True),
            ProfilePermission(profile_id="RES", permission_id="administracao.modulos", allowed=False),
        ])
        await db.flush()
        db.add_all([
            menu("m-projetos", "projetos", "Área de Rede", "/projetos", "folder", 1),
            menu("m-config", "configuracoes", "Administração", "/configuracoes", "settings", 10),
            menu("m-sem-modulo", None, "Sem modulo", "/x", "circle", 20),
            MenuPermission(menu_id="m-projetos", permission_id="projeto.visualizar", allowed=True),
            MenuPermission(menu_id="m-config", permission_id="administracao.modulos", allowed=True),
            card("c1", "projetos", "Projetos", "RES"), card("c2", "admin", "Admin", "ADM"),
            card("c3", "inativo", "Inativo", "ADM,RES"),
            status("ativo", "ativo", "Ativo", True), status("encerrado", "encerrado", "Encerrado"),
            report_type("projetos", "projetos"), report_type("acessos", "acessos"),
        ])
        await db.flush()
        db.add_all([
            report_field("r1", "projetos", "nome"), report_field("r2", "projetos", "status"),
            report_field("r3", "acessos", "fonte"),
        ])
        await db.flush()
        await db.execute(
            DashboardCard.__table__.update().where(DashboardCard.id == "c3").values(active=False)
        )
        await db.commit()
        yield db
    await engine.dispose()


async def test_access_map_includes_only_groups_with_project_associations(session):
    session.add(
        Project(
            id="project-access-map",
            name="Projeto do mapa",
            code="P-MAPA",
            responsible_area="TI",
            created_at=NOW,
            updated_at=NOW,
        )
    )
    await session.flush()
    linked = ProjectGroup(
        group_id="linked-group",
        project_id="project-access-map",
        identifier="entra-linked",
        group_name="Grupo vinculado",
        principal_type="group",
        access_level="leitura",
        source="manual",
        created_at=NOW,
        updated_at=NOW,
    )
    orphan = ProjectGroup(
        group_id="orphan-group",
        project_id="project-access-map",
        identifier="entra-orphan",
        group_name="Grupo sem vínculo",
        principal_type="group",
        access_level="escrita",
        source="manual",
        created_at=NOW,
        updated_at=NOW,
    )
    session.add_all([linked, orphan])
    await session.flush()
    session.add(
        ProjectAccessGroup(project_id="project-access-map", group_id="linked-group")
    )
    await session.commit()

    result = await PlatformRepository(session).access_map()
    group_rows = [row for row in result["rows"] if row["resourceType"] == "grupo"]

    assert result["summary"]["groups"] == 1
    assert [row["groupId"] for row in group_rows] == ["entra-linked"]


# ── context ────────────────────────────────────────────────────────


async def test_context_returns_user_and_permissions_for_active_profile(session):
    result = await PlatformRepository(session).context({"profile_id": "ADM", "id": "s1", "email": "a@x.com", "name": "Ana", "profile_name": "Administrador"})

    assert result["user"] == {"id": "s1", "email": "a@x.com", "nome": "Ana", "perfil_id": "ADM", "perfil_nome": "Administrador"}
    assert result["permissions"] == ["administracao.modulos", "administracao.parametros"]
    assert len(result["modules"]) == 1
    assert {m["id"] for m in result["modules"]} == {"configuracoes"}
    assert {m["nome"] for m in result["modules"]} == {"Administração"}
    assert len(result["dashboardCards"]) == 1  # só c2 (admin); c1 é RES, c3 inativa


async def test_context_excludes_menus_for_module_not_viewable_by_profile(session):
    result = await PlatformRepository(session).context({"profile_id": "RES"})
    assert any(m["id"] == "m-projetos" for m in result["menus"])
    assert not any(m["id"] == "m-config" for m in result["menus"])


async def test_context_returns_menu_without_module_when_public(session):
    result = await PlatformRepository(session).context({"profile_id": "RES"})
    assert any(m["id"] == "m-sem-modulo" for m in result["menus"])


async def test_context_returns_empty_lists_for_no_profile(session):
    result = await PlatformRepository(session).context({"profile_id": None})
    assert result["permissions"] == []
    assert result["modules"] == []
    assert result["menus"] == []
    assert result["dashboardCards"] == []


async def test_context_card_filter_matches_comma_separated_ids(session):
    result = await PlatformRepository(session).context({"profile_id": "RES"})
    assert {c["id"] for c in result["dashboardCards"]} == {"c1"}


# ── dashboard ───────────────────────────────────────────────────────


async def test_dashboard_counts_unique_members_across_projects(session):
    session.add_all([
        Project(id="p1", name="Alpha", code="A", responsible_area="Redes", status="ativo", description="", created_at=NOW, updated_at=NOW),
        Project(id="p2", name="Beta", code="B", responsible_area="Pesquisa", status="ativo", description="", created_at=NOW, updated_at=NOW),
        User(id="u1", user_id="ana", created_at=NOW),
        User(id="u2", user_id="bruno", created_at=NOW),
    ])
    await session.flush()
    session.add_all([
        ProjectMember(project_id="p1", user_id="u1", created_at=NOW),
        ProjectMember(project_id="p2", user_id="u1", created_at=NOW),
        ProjectMember(project_id="p2", user_id="u2", created_at=NOW),
        ProjectFolderAccessSnapshot(
            project_id="p1",
            payload={"entries": [
                {"tipo": "unknown", "sid": "S-1-5-21-2038298172-1297133386-11111-5145051"},
                {"tipo": "group", "membros": [{"login": "diana"}]},
                {"tipo": "wellknown", "sid": "S-1-5-32-544", "grupo": "BUILTIN\\Administradores"},
                {"tipo": "user", "identificador": "sistema", "grupo": "SISTEMA"},
            ]},
            synced_at=NOW,
        ),
        ProjectFolderAccessSnapshot(
            project_id="p2",
            payload={"entries": [
                {"tipo": "unknown", "sid": "s-1-5-21-2038298172-1297133386-11111-5145051"},
                {"tipo": "unknown", "sid": "S-1-5-21-2038298172-1297133386-11111-7630"},
            ]},
            synced_at=NOW,
        ),
    ])
    await session.flush()
    session.add_all(
        [
            ProjectFolderAccessMember(
                project_id="p2",
                entry_key="entry-ana",
                login="ANA",
                name="Ana",
                email="ana@example.com",
            ),
            ProjectFolderAccessMember(
                project_id="p1",
                entry_key="entry-carol",
                login="carol",
                name="Carol",
                email="carol@example.com",
            ),
            ProjectFolderAccessMember(
                project_id="p2",
                entry_key="entry-carol",
                login="CAROL",
                name="Carol",
                email="carol@example.com",
            ),
        ]
    )
    await session.commit()

    result = await PlatformRepository(session).dashboard()

    assert set(result) == {"projects", "totalMembros", "totalMapas", "armazenamentoMb", "activity", "source", "consultedAt"}
    assert result["totalMembros"] == 8
    assert len(result["projects"]) == 2
    assert result["projects"][0]["nome"] == "Alpha"
    assert "armazenamentoUsadoMb" in result["projects"][0]


# ── dashboard: sem chamador, não migrado ─────────────────────────────


__import__("pytest").mark.skip(reason="ORM")
