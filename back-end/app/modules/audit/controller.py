import json
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentUser, require_capabilities
from app.db.session import get_session

from .repository import ActivityLogRepository
from .schemas import ActivityLogIn, ActivityLogOut, ActivityLogPage
from .service import AuditService

router = APIRouter(prefix="/api/audit", tags=["Audit"])


def get_service(session: Annotated[AsyncSession, Depends(get_session)]) -> AuditService:
    return AuditService(ActivityLogRepository(session))


ServiceDependency = Annotated[AuditService, Depends(get_service)]

CLIENT_AUDIT_ACTIONS = frozenset({
    "login", "logout", "login-falha", "sessao-expirada", "alterar-senha",
    "criar-projeto", "editar-projeto", "excluir-projeto", "adicionar-membro",
    "atualizar-membro", "remover-membro", "criar-solicitacao-acesso",
    "aprovar-solicitacao", "negar-solicitacao", "atualizar-papel-usuario",
    "atualizar-matriz-permissoes", "atualizar-parametros", "consultar-mapa-acessos",
    "consultar-area-rede", "consultar-grupos-projeto", "consultar-membros-projeto",
    "consultar-acessos-pasta", "exportar-logs", "exportar-relatorio",
    "servicenow_pagina_acessada", "servicenow_historico_exportado",
    "servicenow_ritm_selected", "servicenow_ritm_query", "servicenow_ritm_status_updated",
    "servicenow_ritm_access_operation", "visualizar_pagina", "enviar_formulario", "criar",
    "erro_frontend", "download", "alterar_status", "exportacao", "cav4_authorization",
    "ativar-projeto", "pausar-projeto", "alterar-responsaveis", "sincronizacao-inicio",
    "sincronizacao-sucesso", "sincronizacao-falha", "ler-pasta", "upload-arquivo",
    "download-arquivo", "excluir-arquivo", "alterar-tamanho-pasta", "conceder-acesso",
    "remover-acesso", "alterar-permissoes", "criar-grupo", "alterar-membros-grupo",
    "alterar-permissoes-grupo", "gerar-relatorio", "download-relatorio",
    "alterar-configuracoes", "acesso-negado", "tentativa-invalida", "acao-administrativa",
    "erro-rede", "timeout", "pasta-indisponivel", "erro-banco", "erro-integracao",
})
MAX_CLIENT_DETAILS_BYTES = 8_192


@router.post("/events", response_model=ActivityLogOut, status_code=status.HTTP_201_CREATED)
async def record_event(request: Request, payload: ActivityLogIn, user: CurrentUser, service: ServiceDependency):
    if payload.action not in CLIENT_AUDIT_ACTIONS:
        raise HTTPException(status_code=422, detail="Ação de auditoria não permitida pela interface")

    details_size = len(json.dumps(payload.details, ensure_ascii=False, default=str).encode("utf-8"))
    if details_size > MAX_CLIENT_DETAILS_BYTES:
        raise HTTPException(status_code=413, detail="Os detalhes do evento excedem o limite permitido")

    user_id = str(user.get("cav4_user_id") or user.get("user_login") or user.get("user_id") or "")
    ip_address = request.client.host if request.client else None
    server_details = {
        **payload.details,
        "identificador_interface": payload.entity_id,
        "origem_evento": "interface",
        "user_agent_servidor": (request.headers.get("user-agent") or "")[:512],
        "aviso_confiabilidade": "Evento informativo enviado pelo navegador; não substitui a auditoria registrada pelo servidor.",
    }
    return await service.record_event(
        user_id=user_id,
        action=payload.action,
        entity=payload.entity,
        entity_id=None,
        details=server_details,
        result="informativo",
        correlation_id=getattr(request.state, "correlation_id", None),
        http_method=request.method,
        route=request.url.path,
        ip_address=ip_address,
        project_id=None,
    )


@router.get("/integrity")
async def verify_integrity(
    service: ServiceDependency,
    _: Annotated[dict, Depends(require_capabilities("audit"))],
    limit: int = Query(default=1000, ge=1, le=5000),
):
    return await service.verify_integrity(limit=limit)


@router.get("/logs", response_model=ActivityLogPage)
async def list_logs(
    request: Request,
    service: ServiceDependency,
    _: Annotated[dict, Depends(require_capabilities("audit"))],
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=100),
    q: str | None = Query(default=None, max_length=120),
    user_id: str | None = Query(default=None, max_length=100),
    action: str | None = Query(default=None, max_length=100),
    entity: str | None = Query(default=None, max_length=100),
    project_id: str | None = Query(default=None, max_length=100),
    project_name: str | None = Query(default=None, max_length=200),
    result: str | None = Query(default=None, max_length=30),
    date_from: Annotated[datetime | None, Query()] = None,
    date_to: Annotated[datetime | None, Query()] = None,
    source: Annotated[Literal["servidor", "interface", "legado"] | None, Query()] = None,
):
    rows, total = await service.list_logs(page=page, limit=limit, query=q, user_id=user_id, action=action, entity=entity, project_id=project_id, project_name=project_name, result=result, date_from=date_from, date_to=date_to, source=source)
    return {"items": rows, "page": page, "limit": limit, "total": total, "total_pages": (total + limit - 1) // limit}
