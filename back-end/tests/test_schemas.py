import pytest
from pydantic import ValidationError

from app.modules.projects.schemas import ProjectCreate
from app.modules.reports.schemas import ReportExportQuery
from app.modules.users.schemas import UserCreate


def test_report_export_rejects_pdf_format():
    with pytest.raises(ValidationError):
        ReportExportQuery(format="pdf")


def test_user_requires_valid_email():
    with pytest.raises(ValidationError):
        UserCreate(name="Usuário", email="invalido")


def test_project_rejects_short_name():
    with pytest.raises(ValidationError):
        ProjectCreate(
            nome="x",
            areaResponsavelId="PESQUISA",
            areaResponsavel="Pesquisa",
        )


def test_project_rejects_empty_responsible_area():
    with pytest.raises(ValidationError):
        ProjectCreate(
            nome="Projeto válido",
            areaResponsavelId="PESQUISA",
            areaResponsavel="",
        )


def test_project_can_be_created_without_groups_roles_or_members():
    project = ProjectCreate(
        nome="Área sem acessos iniciais",
        areaResponsavelId="PESQUISA",
        areaResponsavel="Pesquisa",
    )

    assert project.gruposAcesso == []
    assert project.gestoresIds == []
    assert project.participantesIds == []
