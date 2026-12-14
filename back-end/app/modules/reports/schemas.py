from typing import Literal

from pydantic import BaseModel, ConfigDict


class ReportFilters(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    status: str | None = None
    area: str | None = None
    gestor_id: str | None = None


# TODO(verificar com a equipe de devs): `ReportFieldQuery` e as classes comentadas mais abaixo não têm
# referências no repositório (varredura de 2026-10-14); comentadas em vez de excluídas.
# class ReportFieldQuery(BaseModel):
#     report_code: str


class ReportExportQuery(ReportFilters):
    # PDF é gerado no navegador; o backend exporta apenas formatos tabulares em texto.
    format: Literal["csv", "txt"] = "csv"
    fields: str = ""


# TODO(verificar com a equipe de devs): classes abaixo sem referências no repositório (varredura de
# 2026-10-14); comentadas em vez de excluídas. `ReportFiltersOut` só era usada por `ReportsOut`.
# class ReportResponse(BaseModel):
#     filtros: dict
#     indicadores: dict
#     porArea: list[dict]
#     porStatus: list[dict]
#     projetos: list[dict]
#
#
# class ReportFieldResponse(BaseModel):
#     reportCode: str
#     fields: list[dict]
# class ReportExportResponse(BaseModel):
#     content_type: str
#     filename: str
#     rows: list[dict]
#
#
# class ResearchDomainDecision(BaseModel):
#     domain: str = "research"
#     status: str = "not_implemented"
#     rationale: str = "Pesquisas serão criadas somente após requisitos, ownership e modelo de dados aprovados."
#     boundaries: list[str] = ["researches", "datasets", "publications", "research_access"]
#     dependencies: list[str] = ["projects", "users", "files", "authorization"]
#
#
# class ReportFieldOut(BaseModel):
#     model_config = ConfigDict(from_attributes=True)
#     id: str
#     report_code: str
#     field_key: str
#     label: str
#     source_key: str
#     display_order: int
#     active: bool
#
#
# class ReportProjectOut(BaseModel):
#     model_config = ConfigDict(from_attributes=True)
#     id: str
#     nome: str
#     codigo: str
#     areaResponsavel: str | None = None
#     status: str
#     descricao: str | None = None
#     criadoEm: object | None = None
#     atualizadoEm: object | None = None
#     totalMapas: int = 0
#     totalMembros: int = 0
#
#
# class ReportFiltersOut(BaseModel):
#     status: str
#     area: str | None = None
#     gestorId: str | None = None
#
#
# class ReportsOut(BaseModel):
#     filtros: ReportFiltersOut
#     indicadores: dict
#     porArea: list[dict]
#     porStatus: list[dict]
#     projetos: list[dict]
#
#
# class ReportFieldsOut(BaseModel):
#     reportCode: str
#     fields: list[dict]
#
#
# class PlatformContextOut(BaseModel):
#     user: dict | None
#     permissions: list
#     modules: list[dict]
#     menus: list[dict]
#     dashboardCards: list[dict]
#
#
# class DashboardOut(BaseModel):
#     projects: list[dict]
#     totalMembros: int
#     totalMapas: int
#     armazenamentoMb: int | float
#     pendencias: int
#     activity: list[dict]
#     source: str
#     consultedAt: str
#
#
# class UsersOut(BaseModel):
#     users: list[dict]
#
#
# class CatalogsOut(BaseModel):
#     areas: list[dict]
#     perfis: list[dict]
#     modulos: list[dict]
#     permissoes: list[dict]
#     statusProjetos: list[dict]
#     tiposProjetos: list[dict]
#     tiposRelatorios: list[dict]
#
#
# class FoldersOut(BaseModel):
#     folders: list[dict]
#
#
# class ActivityLogsOut(BaseModel):
#     logs: list[dict]
#     pagination: dict


class AccessMapOut(BaseModel):
    source: str
    consultedAt: str
    summary: dict
    rows: list[dict]


# class AccessRequestOut(BaseModel):
#     request: dict
#
#
# class ErrorOut(BaseModel):
#     error: str
#     message: str
#     details: dict = {}
