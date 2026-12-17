import re
from time import perf_counter
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from pydantic import UUID4
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentUser
from app.core.authorization import canonical_role, require_capability
from app.db.session import get_session
from app.modules.databricks.service import get_pending_ritms_page

from .repository import ServiceNowPresenceRepository, ServiceNowRepository
from .schemas import (
    RitmPresenceHeartbeatRequest,
    RitmPresenceResponse,
    RitmQueryLogPage,
    RitmStatusUpdateRequest,
    RitmStatusUpdateResponse,
)
from .service import query_ritm

router = APIRouter(prefix="/api/servicenow", tags=["ServiceNow"])


def _require_servicenow_access(current_user: dict) -> None:
    role = current_user.get("role") if isinstance(current_user, dict) else None
    if canonical_role(role) != "analista":
        require_capability(current_user, "servicenow_update")


def _query_actor_key(current_user: dict) -> str:
    return str(current_user.get("cav4_user_id") or current_user.get("user_login") or current_user.get("user_id") or "Usuário não identificado")


def _presence_identity(current_user: dict) -> tuple[str, str, str]:
    profile_data = current_user.get("profile_data") or {}
    actor_key = str(
        current_user.get("cav4_user_id")
        or current_user.get("user_login")
        or profile_data.get("cav4_user_id")
        or profile_data.get("user_login")
        or current_user.get("user_id")
        or current_user.get("id")
        or ""
    )
    actor_id = str(
        current_user.get("cav4_user_id")
        or current_user.get("user_login")
        or profile_data.get("cav4_user_id")
        or profile_data.get("user_login")
        or current_user.get("user_id")
        or current_user.get("id")
        or ""
    )
    actor_name = str(
        current_user.get("nome")
        or current_user.get("display_name")
        or profile_data.get("display_name")
        or actor_key
    )
    if not actor_id or not actor_key:
        raise HTTPException(status_code=401, detail="Identidade do analista indisponível")
    return actor_id[:255], actor_key[:80], actor_name[:200]


def _normalize_presence_ritm(ritm_number: str) -> str:
    normalized = ritm_number.strip().upper()
    if not re.fullmatch(r"RITM\d{5,}", normalized):
        raise HTTPException(status_code=422, detail="Identificador RITM inválido")
    return normalized


@router.post("/ritms/{ritm_number}/query")
async def query_ritm_route(
    ritm_number: Annotated[str, Path(min_length=9, max_length=32)],
    request: Request,
    current_user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
):
    _require_servicenow_access(current_user)
    normalized = ritm_number.strip().upper()
    correlation_id = str(uuid4())
    started = perf_counter()
    actor = _query_actor_key(current_user)
    repository = ServiceNowRepository(session)
    try:
        result = await query_ritm(normalized)
    except HTTPException as error:
        await repository.record_query(
            ritm_number=normalized[:32],
            actor=actor,
            status="Não encontrado" if error.status_code == 404 else "Falha de integração",
            duration_ms=int((perf_counter() - started) * 1000),
            message=str(error.detail),
            correlation_id=correlation_id,
        )
        request.state.audit_action = "servicenow_ritm_query"
        request.state.audit_entity = "servicenow_ritm"
        request.state.audit_entity_id = normalized[:32]
        raise
    await repository.record_query(
        ritm_number=normalized,
        actor=actor,
        status="Sucesso" if result else "Não encontrado",
        duration_ms=int((perf_counter() - started) * 1000),
        message=(
            f"{len(result)} registro(s) encontrado(s) no grid SIGAC-AIDA."
            if result
            else "Nenhum registro encontrado para este identificador_pai."
        ),
        correlation_id=correlation_id,
    )
    request.state.audit_action = "servicenow_ritm_query"
    request.state.audit_entity = "servicenow_ritm"
    request.state.audit_entity_id = normalized
    return result


@router.post(
    "/ritms/{ritm_number}/presence/heartbeat",
    response_model=RitmPresenceResponse,
)
async def heartbeat_ritm_presence(
    ritm_number: Annotated[str, Path(min_length=9, max_length=32)],
    payload: RitmPresenceHeartbeatRequest,
    request: Request,
    current_user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> RitmPresenceResponse:
    _require_servicenow_access(current_user)
    request.state.audit_skip = True
    normalized = _normalize_presence_ritm(ritm_number)
    actor_id, actor_key, actor_name = _presence_identity(current_user)
    analysts = await ServiceNowPresenceRepository(session).heartbeat(
        ritm_number=normalized,
        actor_id=actor_id,
        actor_key=actor_key,
        actor_name=actor_name,
        client_id=str(payload.client_id),
    )
    return RitmPresenceResponse(analysts=analysts)


@router.delete(
    "/ritms/{ritm_number}/presence/{client_id}",
    status_code=204,
    response_class=Response,
)
async def leave_ritm_presence(
    ritm_number: Annotated[str, Path(min_length=9, max_length=32)],
    client_id: Annotated[UUID4, Path()],
    request: Request,
    current_user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Response:
    _require_servicenow_access(current_user)
    request.state.audit_skip = True
    normalized = _normalize_presence_ritm(ritm_number)
    actor_id, _, _ = _presence_identity(current_user)
    await ServiceNowPresenceRepository(session).leave(
        ritm_number=normalized,
        actor_id=actor_id,
        client_id=str(client_id),
    )
    return Response(status_code=204)


@router.get("/query-history", response_model=RitmQueryLogPage)
async def list_query_history(
    current_user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=100),
    ritm_number: str | None = Query(default=None, min_length=9, max_length=32, pattern=r"^RITM\d{5,}$"),
):
    _require_servicenow_access(current_user)
    normalized = ritm_number.strip().upper() if ritm_number else None
    rows, total = await ServiceNowRepository(session).list_queries(page=page, limit=limit, ritm_number=normalized)
    return {
        "items": [{
            "id": row.id,
            "ritmNumber": row.ritm_number,
            "timestamp": row.created_at,
            "status": row.status,
            "durationMs": row.duration_ms,
            "actor": row.actor,
            "message": row.message,
            "correlationId": row.correlation_id,
        } for row in rows],
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": (total + limit - 1) // limit,
    }


@router.get("/ritms/pending")
async def list_pending_ritms(
    request: Request,
    current_user: CurrentUser,
    page: int = Query(default=1, ge=1, le=66_667),
    status: str | None = Query(default=None, max_length=32),
):
    _require_servicenow_access(current_user)
    request.state.audit_action = "servicenow_pending_ritms_read"
    request.state.audit_entity = "servicenow_ritm_queue"
    request.state.audit_entity_id = f"page:{page}:status:{status or 'todos'}"
    return await get_pending_ritms_page(page, status)


@router.post("/ritms/{ritm_number}/groups/{group_id}/operations")
async def process_group_operation(ritm_number: str, group_id: str, request: Request, current_user: CurrentUser):
    _require_servicenow_access(current_user)
    request.state.audit_action = "servicenow_access_operation_blocked"
    request.state.audit_entity = "servicenow_access_group"
    request.state.audit_entity_id = f"{ritm_number.strip().upper()}:{group_id[:64]}"
    raise HTTPException(status_code=503, detail="Provisionamento de grupos indisponível: contrato do executor de acesso pendente.")


@router.put("/ritms/{ritm_number}/status", response_model=RitmStatusUpdateResponse)
async def update_ritm_status_route(
    ritm_number: str,
    payload: RitmStatusUpdateRequest,
    request: Request,
    current_user: CurrentUser,
) -> RitmStatusUpdateResponse:
    _require_servicenow_access(current_user)
    request.state.audit_action = "servicenow_status_update_blocked"
    request.state.audit_entity = "servicenow_ritm"
    request.state.audit_entity_id = ritm_number.strip().upper()
    raise HTTPException(
        status_code=503,
        detail="A atualização de status está bloqueada até que todas as operações de acesso sejam confirmadas pelo executor.",
    )
