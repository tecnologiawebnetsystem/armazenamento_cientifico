import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from pydantic import UUID4
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentUser, require_capabilities
from app.core.authorization import require_capability
from app.core.config import settings
from app.core.exceptions import ConflictException
from app.db.session import get_session
from app.modules.projects.models import Project, ProjectAccessGroup, ProjectGroup
from app.modules.projects.repository import ProjectRepository, ProjectViewPresenceRepository
from app.modules.projects.schemas import (
    AccessGroupCreate,
    AccessGroupOut,
    AccessGroupPatch,
    AccessMapGroupOut,
    AccessMapOut,
    FolderAccessEntryOut,
    FolderAccessOut,
    ProjectAccessGroupsOut,
    ProjectCodePreviewRequest,
    ProjectCreate,
    ProjectGroupCatalogOut,
    ProjectMemberCandidateOut,
    ProjectMemberCreate,
    ProjectMemberOut,
    ProjectMemberPatch,
    ProjectOut,
    ProjectPatch,
    ProjectPresenceHeartbeatRequest,
    ProjectPresenceResponse,
)
from app.modules.projects.service import ProjectService

router = APIRouter(prefix="/api/projects", tags=["Projects"])
logger = logging.getLogger(__name__)


def get_service(session: Annotated[AsyncSession, Depends(get_session)]) -> ProjectService:
    return ProjectService(ProjectRepository(session), audit_folder=settings.audit_folder)


def serialize_project(
    project: Project,
    responsaveis: list[str] | None = None,
    area_nome: str | None = None,
    armazenamento_bytes: int = 0,
    total_membros_acesso: int = 0,
) -> ProjectOut:
    return ProjectOut(
        id=project.id,
        nome=project.name or "",
        codigo=project.code or "",
        areaResponsavel=area_nome or project.responsible_area or "",
        descricao=project.description or "",
        status=project.status or "ativo",
        gestoresIds=project.managers_ids or [],
        responsaveis=responsaveis or [],
        participantesIds=project.participants_ids or [],
        criadoEm=project.created_at or datetime.now(UTC).replace(tzinfo=None),
        atualizadoEm=project.updated_at or datetime.now(UTC).replace(tzinfo=None),
        pastaMae=project.parent_folder or "",
        armazenamentoUsadoMb=round(armazenamento_bytes / (1024 * 1024), 2),
        totalMembrosAcesso=total_membros_acesso,
    )


def project_presence_identity(user: dict) -> tuple[str, str, str]:
    profile = user.get("profile_data") or {}
    actor_id = str(
        user.get("cav4_user_id")
        or user.get("user_login")
        or profile.get("cav4_user_id")
        or profile.get("user_login")
        or user.get("user_id")
        or user.get("id")
        or ""
    )
    actor_key = str(user.get("cav4_user_id") or user.get("user_login") or profile.get("cav4_user_id") or profile.get("user_login") or actor_id)
    actor_name = str(user.get("nome") or user.get("name") or profile.get("name") or actor_key)
    return actor_id, actor_key, actor_name


async def responsible_names(service: ProjectService, project: Project) -> list[str]:
    manager_ids = [str(value) for value in (project.managers_ids or [])]
    rows = await service.list_users_by_ids(manager_ids)
    resolved = {key: user.user_id for user in rows for key in (user.id, user.user_id)}
    return [resolved.get(manager_id, manager_id) for manager_id in manager_ids]


def project_not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Projeto não encontrado")


def mark_audit(request: Request, *, action: str, entity: str, entity_id: str, project_id: str, details: dict | None = None) -> None:
    request.state.audit_action = action
    request.state.audit_entity = entity
    request.state.audit_entity_id = entity_id
    request.state.audit_project_id = project_id
    request.state.audit_details = details or {}


def serialize_members(rows) -> list[ProjectMemberOut]:
    return [
        ProjectMemberOut(
            projectId=member.project_id,
            userId=member.user_id,
            papel=member.role,
            adicionadoEm=member.created_at,
            user={
                "id": user.id,
                "userId": user.user_id,
                "perfilId": user.profile_id,
                "perfilNome": profile.name if profile else None,
                "perfilRole": profile.role if profile else None,
            },
        )
        for member, user, profile in rows
    ]


def serialize_access_group(
    principal: ProjectGroup, association: ProjectAccessGroup
) -> AccessGroupOut:
    return AccessGroupOut(
        id=principal.group_id,
        projectId=association.project_id,
        groupName=principal.group_name,
        identifier=principal.identifier,
        groupId=principal.identifier,
        principalType=principal.principal_type,
        accessLevel=principal.access_level,
        source=principal.source,
        createdAt=principal.created_at,
        updatedAt=principal.updated_at,
    )


@router.get("", response_model=dict)
async def list_projects(
    service: Annotated[ProjectService, Depends(get_service)], user: CurrentUser
):
    role = user["role"] or "solicitante"
    projects = await service.list_projects(str(user.get("user_id") or user["id"]), str(role))
    areas = {area.id: area.name for area in await service.list_areas()}
    project_ids = [project.id for project in projects]
    storage_by_project = await service.storage_by_project_ids(project_ids)
    member_counts = await service.effective_member_counts(project_ids)
    return {
        "projects": [
            serialize_project(
                project,
                area_nome=areas.get(project.responsible_area),
                armazenamento_bytes=storage_by_project.get(str(project.id), 0),
                total_membros_acesso=member_counts.get(str(project.id), 0),
            )
            for project in projects
        ]
    }


@router.post("", response_model=dict, status_code=201)
async def create_project(
    request: Request,
    data: ProjectCreate,
    service: Annotated[ProjectService, Depends(get_service)],
    user: CurrentUser,
):
    require_capability(user, "create")
    try:
        project = await service.create_project(data)
    except ConflictException as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    mark_audit(request, action="criar-projeto", entity="projeto", entity_id=project.id, project_id=project.id, details={"codigo": project.code, "nome": project.name, "grupos_acesso_iniciais": len(data.gruposAcesso)})
    return {"project": serialize_project(project)}


@router.post("/code-preview", response_model=dict)
async def preview_project_code(
    data: ProjectCodePreviewRequest,
    service: Annotated[ProjectService, Depends(get_service)],
    user: CurrentUser,
):
    require_capability(user, "create")
    try:
        code = await service.preview_project_code(
            data.areaResponsavelId, data.areaResponsavel
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"codigo": code}


@router.patch("/{project_id}", response_model=dict)
async def update_project(
    request: Request,
    project_id: str,
    data: ProjectPatch,
    service: Annotated[ProjectService, Depends(get_service)],
    _: Annotated[dict, Depends(require_capabilities("update"))],
):
    try:
        project = await service.update_project(project_id, data)
    except LookupError as error:
        raise project_not_found() from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except SQLAlchemyError as error:
        logger.exception("project_status_update_failed project_id=%s", project_id)
        raise HTTPException(
            status_code=409, detail="Não foi possível atualizar a área de rede no banco de dados"
        ) from error
    mark_audit(request, action="editar-projeto", entity="projeto", entity_id=project.id, project_id=project.id, details={"codigo": project.code, "campos": list(data.model_fields_set)})
    return {"project": serialize_project(project)}


@router.delete("/{project_id}", status_code=204)
async def delete_project(
    request: Request,
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    _: Annotated[dict, Depends(require_capabilities("delete"))],
):
    project = await service.get_project(project_id)
    if not project or not await service.delete_project(project_id):
        raise project_not_found()
    mark_audit(request, action="excluir-projeto", entity="projeto", entity_id=project_id, project_id=project_id, details={"codigo": project.code, "nome": project.name})


@router.get("/areas", response_model=dict)
async def list_responsible_areas(
    service: Annotated[ProjectService, Depends(get_service)],
    _: Annotated[dict, Depends(require_capabilities("read"))],
):
    areas = await service.list_areas()
    return {
        "areas": [
            {
                "id": area.id,
                "nome": area.name,
                "prefixo": area.prefix,
                "proximoCodigo": area.preview_code(),
            }
            for area in areas
        ]
    }


@router.get("/responsible-candidates", response_model=list[dict])
async def search_responsible_candidates(
    service: Annotated[ProjectService, Depends(get_service)],
    _: Annotated[dict, Depends(require_capabilities("create"))],
    search: str = Query(min_length=1, max_length=80),
):
    users = await service.search_responsible_candidates(search)
    return [{"userId": user.user_id} for user in users]


@router.get("/{project_id}", response_model=dict)
async def get_project(
    request: Request,
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: CurrentUser,
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    role = user["role"] or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")
    mark_audit(
        request,
        action="consultar-area-rede",
        entity="projeto",
        entity_id=project_id,
        project_id=project_id,
        details={"codigo": project.code, "nome": project.name},
    )
    return {"project": serialize_project(project)}


async def require_project_view_access(
    project_id: str,
    service: ProjectService,
    user: dict,
) -> None:
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    role = str(user.get("role") or "solicitante")
    user_id = str(user.get("user_id") or user.get("id") or "")
    if not await service.can_view(project_id, user_id, role):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")


@router.post(
    "/{project_id}/presence/heartbeat",
    response_model=ProjectPresenceResponse,
)
async def heartbeat_project_presence(
    project_id: str,
    payload: ProjectPresenceHeartbeatRequest,
    request: Request,
    service: Annotated[ProjectService, Depends(get_service)],
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ProjectPresenceResponse:
    await require_project_view_access(project_id, service, user)
    request.state.audit_skip = True
    actor_id, actor_key, actor_name = project_presence_identity(user)
    if not actor_id:
        raise HTTPException(status_code=401, detail="Identidade do usuário não encontrada")
    analysts = await ProjectViewPresenceRepository(session).heartbeat(
        project_id=project_id,
        actor_id=actor_id,
        actor_key=actor_key,
        actor_name=actor_name,
        client_id=str(payload.client_id),
    )
    return ProjectPresenceResponse(analysts=analysts)


@router.delete(
    "/{project_id}/presence/{client_id}",
    status_code=204,
    response_class=Response,
)
async def leave_project_presence(
    project_id: str,
    client_id: Annotated[UUID4, Path()],
    request: Request,
    service: Annotated[ProjectService, Depends(get_service)],
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Response:
    await require_project_view_access(project_id, service, user)
    request.state.audit_skip = True
    actor_id, _, _ = project_presence_identity(user)
    await ProjectViewPresenceRepository(session).leave(
        project_id=project_id,
        actor_id=actor_id,
        client_id=str(client_id),
    )
    return Response(status_code=204)


@router.get(
    "/{project_id}/access-map",
    response_model=AccessMapOut,
    summary="Consultar mapa de acessos do projeto",
    description="Consolida o projeto, grupos, membros e a fonte/instante da consulta, respeitando o escopo autorizado.",
    responses={
        403: {"description": "Usuário sem a capacidade access_map ou sem acesso ao projeto."},
        404: {"description": "Projeto inexistente."},
        502: {"description": "Falha na fonte de dados necessária para consolidar o mapa."},
    },
)
async def get_project_access_map(
    request: Request,
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("access_map"))],
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    role = user.get("role") or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")
    try:
        members = serialize_members(await service.list_members(project_id))
    except (SQLAlchemyError, OSError, TimeoutError) as error:
        raise HTTPException(
            status_code=502, detail="Falha ao consultar a fonte de acessos"
        ) from error
    stored_groups = await service.list_access_groups(project_id)
    groups = [
        AccessMapGroupOut(
            nome=principal.group_name,
            fonte=principal.source,
            identificadores=[principal.identifier],
            nivel=principal.access_level,
            principalType=principal.principal_type,
        )
        for principal, association in stored_groups
    ]
    gaps = []
    if not any(group.nivel == "leitura" for group in groups):
        gaps.append("grupo de leitura não configurado")
    if not any(group.nivel == "escrita" for group in groups):
        gaps.append("grupo de escrita não configurado")
    if not members:
        gaps.append("projeto sem membros vinculados")
    areas = {area.id: area.name for area in await service.list_areas()}
    mark_audit(
        request,
        action="consultar-mapa-acessos",
        entity="projeto",
        entity_id=project_id,
        project_id=project_id,
        details={"grupos": len(groups), "membros": len(members)},
    )
    return AccessMapOut(
        project=serialize_project(
            project, await responsible_names(service, project), areas.get(project.responsible_area)
        ),
        projectId=project.id,
        groups=groups,
        members=members,
        source="database",
        consultedAt=datetime.now(UTC),
        gaps=gaps,
    )


# TODO(verificar com a equipe de devs): rota sem chamador no repositório (varredura de 2026-10-14) e que
# decide o escopo por cabeçalhos X-User-Id/X-User-Role enviados pelo cliente, em vez da sessão. Comentada
# em vez de excluída; a listagem oficial é GET /api/projects. Se algum sistema externo a usa, confirmar antes.
# Se voltar, importar `Header` de fastapi.
# @router.get("/layered", response_model=list[ProjectOut])
# async def list_projects_layered(
#     service: Annotated[ProjectService, Depends(get_service)],
#     _: CurrentUser,
#     x_user_id: Annotated[str, Header()] = "",
#     x_user_role: Annotated[str, Header()] = "solicitante",
# ):
#     return [serialize_project(project) for project in await service.list_projects(x_user_id, x_user_role)]


@router.get("/{project_id}/members", response_model=list[ProjectMemberOut])
async def list_project_members(
    request: Request,
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("access_map"))],
):
    if not await service.get_project(project_id):
        raise project_not_found()
    if not await service.can_view(
        project_id, str(user.get("user_id") or user["id"]), str(user.get("role") or "")
    ):
        raise HTTPException(status_code=403, detail="Sem acesso a esta área de rede")
    members = serialize_members(await service.list_members(project_id))
    mark_audit(
        request,
        action="consultar-membros-projeto",
        entity="projeto",
        entity_id=project_id,
        project_id=project_id,
        details={"quantidade": len(members)},
    )
    return members


@router.get(
    "/{project_id}/member-candidates",
    response_model=list[ProjectMemberCandidateOut],
)
async def search_project_member_candidates(
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("update"))],
    search: str = Query(min_length=2, max_length=80),
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    if not await service.can_view(
        project_id, str(user.get("user_id") or user["id"]), str(user.get("role") or "")
    ):
        raise HTTPException(status_code=403, detail="Sem acesso a esta área de rede")
    return [
        ProjectMemberCandidateOut(
            id=member_user.id,
            userId=member_user.user_id,
            perfilId=member_user.profile_id,
            perfilNome=profile.name if profile else None,
            perfilRole=profile.role if profile else None,
        )
        for member_user, profile in await service.search_member_candidates(project_id, search)
    ]


@router.post(
    "/{project_id}/members",
    response_model=ProjectMemberOut,
    status_code=201,
)
async def add_project_member(
    request: Request,
    project_id: str,
    data: ProjectMemberCreate,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("update"))],
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    if not await service.can_view(
        project_id, str(user.get("user_id") or user["id"]), str(user.get("role") or "")
    ):
        raise HTTPException(status_code=403, detail="Sem acesso a esta área de rede")
    try:
        await service.add_member(project_id, data.userId, data.papel)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ConflictException as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except IntegrityError as error:
        raise HTTPException(
            status_code=409,
            detail="Este usuário já possui acesso a esta área de rede",
        ) from error
    member_rows = await service.list_members(project_id)
    member = next(row for row in member_rows if row[0].user_id == data.userId)
    mark_audit(request, action="adicionar-membro", entity="membro_projeto", entity_id=project_id, project_id=project_id, details={"membro_id": data.userId, "papel": data.papel, "projeto": project.name})
    return serialize_members([member])[0]


@router.patch(
    "/{project_id}/members/{member_user_id}",
    response_model=ProjectMemberOut,
)
async def update_project_member(
    request: Request,
    project_id: str,
    member_user_id: str,
    data: ProjectMemberPatch,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("update"))],
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    if not await service.can_view(
        project_id, str(user.get("user_id") or user["id"]), str(user.get("role") or "")
    ):
        raise HTTPException(status_code=403, detail="Sem acesso a esta área de rede")
    try:
        await service.update_member(project_id, member_user_id, data.papel)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    member_rows = await service.list_members(project_id)
    member = next(row for row in member_rows if row[0].user_id == member_user_id)
    mark_audit(request, action="atualizar-membro", entity="membro_projeto", entity_id=project_id, project_id=project_id, details={"membro_id": member_user_id, "papel_novo": data.papel, "projeto": project.name})
    return serialize_members([member])[0]


@router.delete("/{project_id}/members/{member_user_id}", status_code=204)
async def remove_project_member(
    request: Request,
    project_id: str,
    member_user_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("update"))],
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    if not await service.can_view(
        project_id, str(user.get("user_id") or user["id"]), str(user.get("role") or "")
    ):
        raise HTTPException(status_code=403, detail="Sem acesso a esta área de rede")
    if not await service.delete_member(project_id, member_user_id):
        raise HTTPException(status_code=404, detail="Membro não encontrado nesta área de rede")
    mark_audit(request, action="remover-membro", entity="membro_projeto", entity_id=project_id, project_id=project_id, details={"membro_id": member_user_id, "projeto": project.name})


# ── Project Access Groups ─────────────────────────────────────────


@router.get("/groups/catalog", response_model=list[ProjectGroupCatalogOut])
async def search_project_groups_catalog(
    service: Annotated[ProjectService, Depends(get_service)],
    _: Annotated[dict, Depends(require_capabilities("access_map"))],
    search: str = Query(min_length=2, max_length=256),
    principal_type: str = Query(alias="principalType", pattern="^(group|role)$"),
):
    groups = await service.search_catalog_groups(principal_type, search)
    return [
        ProjectGroupCatalogOut(
            id=group.group_id,
            identifier=group.identifier,
            groupName=group.group_name,
            principalType=group.principal_type,
        )
        for group in groups
    ]


@router.get("/{project_id}/access-groups", response_model=ProjectAccessGroupsOut)
async def list_project_access_groups(
    request: Request,
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: CurrentUser,
    access_level: str | None = Query(
        None, alias="nivel", description="Filtrar por nível: leitura, escrita, administrador, etc."
    ),
):
    """Lista os grupos de acesso vinculados ao projeto, com filtro opcional por nível."""
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    role = user.get("role") or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")
    groups = await service.list_access_groups(project_id, access_level)
    mark_audit(
        request,
        action="consultar-grupos-projeto",
        entity="projeto",
        entity_id=project_id,
        project_id=project_id,
        details={"quantidade": len(groups), "nivel": access_level},
    )
    return ProjectAccessGroupsOut(
        projectId=project_id,
        projectName=project.name or "",
        groups=[
            serialize_access_group(principal, association) for principal, association in groups
        ],
        total=len(groups),
    )


@router.get(
    "/{project_id}/folder-access",
    response_model=FolderAccessOut,
    summary="Consultar acessos da pasta do projeto",
    description="Retorna a última sincronização persistida, sem consultar a rede ou o diretório.",
    responses={
        403: {"description": "Usuário sem a permissão pesquisa.visualizar ou fora do escopo do projeto."},
        404: {"description": "Projeto inexistente."},
    },
)
async def get_project_folder_access(
    request: Request,
    project_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("access_map"))],
):
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    role = user.get("role") or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")

    snapshot = await service.get_folder_access_snapshot(project_id)
    if snapshot is not None:
        result = FolderAccessOut.model_validate(snapshot)
    else:
        folder = (project.parent_folder or "").strip()
        entries = [
            FolderAccessEntryOut(
                grupo=principal.group_name,
                identificador=principal.identifier,
                tipo=principal.principal_type,
                nivelSigac=principal.access_level,
                situacao=(
                    "papel_aplicacao"
                    if principal.principal_type == "role"
                    else "nao_verificado"
                ),
                fonteDiretorio="none",
                membros=[],
            )
            for principal, _association in await service.list_access_groups(project_id)
        ]
        result = FolderAccessOut(
            projectId=project_id,
            projectName=project.name or "",
            pasta=folder,
            aclStatus="sem_pasta" if not folder else "indisponivel",
            aclMensagem=(
                "O projeto não tem pasta raiz cadastrada."
                if not folder
                else "Ainda não sincronizado. Use o botão Sincronizar para consultar a rede e o diretório."
            ),
            herancaBloqueada=None,
            proprietario=None,
            entries=entries,
            alertas=[],
            avisos=[],
            consultadoEm=datetime.now(UTC),
        )

    logger.info(
        "folder_access_loaded_from_database project_id=%s acl_status=%s entries=%d members=%d",
        project_id,
        result.aclStatus,
        len(result.entries),
        sum(len(entry.membros) for entry in result.entries),
    )
    mark_audit(
        request,
        action="consultar-acessos-pasta",
        entity="projeto",
        entity_id=project_id,
        project_id=project_id,
        details={
            "projeto": project.name,
            "acl": result.aclStatus,
            "principais": len(result.entries),
            "membros": sum(len(entry.membros) for entry in result.entries),
            "fonte": "banco",
        },
    )
    return result


@router.post("/{project_id}/access-groups", response_model=AccessGroupOut, status_code=201)
async def create_project_access_group(
    request: Request,
    project_id: str,
    data: AccessGroupCreate,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("access_map"))],
):
    """Associa um grupo Entra ID ao projeto com nível de acesso categorizado."""
    project = await service.get_project(project_id)
    if not project:
        raise project_not_found()
    role = user.get("role") or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")
    try:
        group = await service.create_access_group(project_id, data)
    except LookupError as error:
        raise project_not_found() from error
    except ConflictException as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    mark_audit(request, action="criar-grupo", entity="grupo_acesso", entity_id=group[0].group_id, project_id=project_id, details={"nome": group[0].group_name, "identifier": group[0].identifier, "tipo": group[0].principal_type, "nivel": group[0].access_level, "projeto": project.name})
    return serialize_access_group(*group)


@router.patch("/{project_id}/access-groups/{access_group_id}", response_model=AccessGroupOut)
async def update_project_access_group(
    request: Request,
    project_id: str,
    access_group_id: str,
    data: AccessGroupPatch,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("access_map"))],
):
    """Atualiza o nível de acesso de um grupo vinculado."""
    role = user.get("role") or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")
    try:
        group = await service.update_access_group(project_id, access_group_id, data)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ConflictException as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return serialize_access_group(*group)


@router.delete("/{project_id}/access-groups/{access_group_id}", status_code=204)
async def delete_project_access_group(
    request: Request,
    project_id: str,
    access_group_id: str,
    service: Annotated[ProjectService, Depends(get_service)],
    user: Annotated[dict, Depends(require_capabilities("access_map"))],
):
    """Remove um grupo de acesso do projeto."""
    role = user.get("role") or "solicitante"
    if not await service.can_view(project_id, str(user.get("user_id") or user["id"]), str(role)):
        raise HTTPException(status_code=403, detail="Sem acesso a este projeto")
    if not await service.delete_access_group(project_id, access_group_id):
        raise HTTPException(status_code=404, detail="Grupo de acesso não encontrado")
