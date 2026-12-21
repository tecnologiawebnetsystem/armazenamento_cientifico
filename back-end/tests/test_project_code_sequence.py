from datetime import datetime

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.modules.projects.models import Project, ServiceNowAreaSequence
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import ProjectCreate
from app.modules.projects.service import ProjectService


@pytest.fixture
async def repository():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Project.__table__.create)
        await connection.run_sync(ServiceNowAreaSequence.__table__.create)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield ProjectRepository(session)
    await engine.dispose()


@pytest.mark.asyncio
async def test_area_sequence_starts_at_one_and_increments(repository):
    candidates = ProjectService._area_prefix_candidates("RESERVATORIO")

    assert candidates[0] == "RES"
    assert await repository.preview_area_code("RESERVATORIO", "Reservatório", candidates) == ("RES", 1)
    assert await repository.allocate_area_code("RESERVATORIO", "Reservatório", candidates) == ("RES", 1)
    await repository.session.commit()
    assert await repository.preview_area_code("RESERVATORIO", "Reservatório", candidates) == ("RES", 2)
    assert await repository.allocate_area_code("RESERVATORIO", "Reservatório", candidates) == ("RES", 2)


@pytest.mark.asyncio
async def test_area_prefix_extends_when_another_area_uses_same_prefix(repository):
    first_key = "RESERVATORIO"
    second_key = "RESIDUOS"

    assert await repository.allocate_area_code(
        first_key, "Reservatório", ProjectService._area_prefix_candidates(first_key)
    ) == ("RES", 1)
    assert await repository.allocate_area_code(
        second_key, "Resíduos", ProjectService._area_prefix_candidates(second_key)
    ) == ("RESI", 1)


@pytest.mark.asyncio
async def test_area_sequence_continues_after_existing_project_codes(repository):
    now = datetime.now()
    repository.session.add(
        Project(
            id="existing-project",
            name="Projeto existente",
            code="ENG-0007",
            responsible_area="Engenharia",
            managers_ids=[],
            write_group="",
            read_group="",
            write_identity_role="",
            read_identity_role="",
            snow_task_number="",
            parent_folder="",
            description="",
            status="ativo",
            participants_ids=[],
            created_at=now,
            updated_at=now,
        )
    )
    await repository.session.flush()
    area_key = "ENGENHARIA"

    assert await repository.allocate_area_code(
        area_key, "Engenharia", ProjectService._area_prefix_candidates(area_key)
    ) == ("ENG", 8)


@pytest.mark.asyncio
async def test_area_prefix_changes_when_existing_code_belongs_to_another_area(repository):
    now = datetime.now()
    repository.session.add(
        Project(
            id="other-area-project",
            name="Área existente",
            code="ENG-0007",
            responsible_area="Outra área",
            managers_ids=[],
            write_group="",
            read_group="",
            write_identity_role="",
            read_identity_role="",
            snow_task_number="",
            parent_folder="",
            description="",
            status="ativo",
            participants_ids=[],
            created_at=now,
            updated_at=now,
        )
    )
    await repository.session.flush()
    area_key = "ENGENHARIA"

    assert await repository.allocate_area_code(
        area_key, "Engenharia", ProjectService._area_prefix_candidates(area_key)
    ) == ("ENGE", 1)


@pytest.mark.asyncio
async def test_project_creation_stores_json_area_and_generated_code(repository):
    project = await ProjectService(repository).create_project(
        ProjectCreate(
            nome="Caracterização de Reservatórios",
            areaResponsavelId="RESERVATORIO",
            areaResponsavel="Reservatório",
        )
    )

    assert project.code == "RES-0001"
    assert project.responsible_area == "Reservatório"
