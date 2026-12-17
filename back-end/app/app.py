import logging
from contextlib import asynccontextmanager
from time import perf_counter
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import app.db.session as database_session
from app.api.routes.cav4_auth import email_router as email_auth_router
from app.api.routes.cav4_auth import router as cav4_auth_router
from app.api.routes.health import legacy_router as legacy_health_router
from app.api.routes.health import router as health_router
from app.core.config import settings
from app.core.exceptions import AppException
from app.core.logging import configure_logging, reset_request_id, set_request_id
from app.modules.audit.module import router as audit_router
from app.modules.audit.repository import ActivityLogRepository
from app.modules.catalogs.module import router as catalogs_router
from app.modules.databricks.module import router as databricks_router
from app.modules.folders.module import router as folders_router
from app.modules.platform.module import router as platform_router
from app.modules.projects.module import router as projects_router
from app.modules.reports.module import router as reports_router
from app.modules.servicenow.module import router as servicenow_router
from app.modules.users.module import router as users_router

configure_logging(settings.log_level)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info(
        "[DIAGNOSTIC] application_startup database_engine=%s migrations=alembic startup_schema_mutation=false cav4_enabled=%s ca_ssl_verify=%s ca_ssl_truststore=%s db_ssl_verify=%s frontend_url=%s",
        settings.database_engine,
        settings.cav4_enabled,
        settings.ca_ssl_verify,
        settings.ca_ssl_use_truststore,
        settings.db_ssl_verify,
        settings.frontend_url,
    )
    # TODO: Reativar checagem de banco após estabilização do deploy.
    # try:
    #     await connect()
    # except (SQLAlchemyError, OSError, RuntimeError) as exc:
    #     logger.warning("application_startup database_connection=unavailable error=%s", type(exc).__name__)
    # else:
    #     logger.info("application_ready database_connection=ok")
    logger.info("application_ready database_connection=skipped")
    try:
        yield
    finally:
        await database_session.disconnect()
        logger.info("application_shutdown complete=true")


API_DESCRIPTION = """
API REST do **SIGAC — Sistema de Gestão de Acesso ao Armazenamento Científico**.
""".strip()

TAGS_METADATA = [
    {"name": "Health", "description": "Verificação de disponibilidade da API e do banco."},
    {"name": "Authentication", "description": "Login local, logout, sessão e integração corporativa CAV4."},
    {"name": "Projects", "description": "Cadastro, consulta, atualização e membros da área de rede."},
    {"name": "Folders", "description": "Consulta somente leitura das pastas vinculadas a área de rede."},
    {"name": "Dashboard", "description": "Indicadores executivos e visão consolidada do portfólio."},
    {"name": "Reports", "description": "Relatórios, exportações e filtros analíticos."},
    {"name": "Databricks", "description": "Consultas somente leitura à origem Databricks."},
    {"name": "Directory", "description": "Usuários e catálogos disponíveis ao usuário autenticado."},
    {"name": "Security", "description": "Permissões, configurações e solicitações de acesso."},
    {"name": "Audit", "description": "Logs de auditoria e exportações administrativas."},
]


def create_app() -> FastAPI:
    application = FastAPI(title=settings.app_name, version=settings.app_version, description=API_DESCRIPTION, openapi_tags=TAGS_METADATA, lifespan=lifespan, docs_url="/docs" if settings.expose_api_docs else None, redoc_url="/redoc" if settings.expose_api_docs else None, openapi_url="/openapi.json" if settings.expose_api_docs else None)
    application.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True, allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"], allow_headers=["Content-Type", "Authorization", "X-Request-ID"], max_age=600)

    @application.middleware("http")
    async def request_security_and_logging(request: Request, call_next: Any):
        started_at = perf_counter()
        # O identificador é gerado no servidor para evitar spoofing e injeção em logs.
        request_id = str(uuid4())
        context_token = set_request_id(request_id)
        request.state.correlation_id = request_id
        logger.info(
            "request_start method=%s path=%s",
            request.method,
            request.url.path,
            extra={"request_id": request_id, "method": request.method, "path": request.url.path},
        )
        response = None
        try:
            response = await call_next(request)
        finally:
            duration_ms = (perf_counter() - started_at) * 1000
            try:
                database_session.configure_engine()
            except Exception:
                logger.exception("audit_engine_configuration_failed correlation_id=%s", request_id)
            skip_logged_event = request.url.path == "/api/audit/events" and response is not None and response.status_code < 400
            if not skip_logged_event and not getattr(request.state, "audit_skip", False) and database_session.session_factory is not None:
                try:
                    async with database_session.session_factory() as audit_session:
                        user = getattr(request.state, "audit_user", {})
                        # O user_id de negócio do SIGAC é o código, por exemplo GFZ3; não o UUID técnico da sessão.
                        user_id = str(
                            user.get("audit_user_id")
                            or user.get("cav4_user_id")
                            or user.get("user_id")
                            or user.get("profile_data", {}).get("cav4_user_id")
                            or user.get("profile_data", {}).get("user_login")
                            or user.get("profile_data", {}).get("user_id")
                            or user.get("id")
                            or ""
                        ) if isinstance(user, dict) else ""
                        status_code = response.status_code if response is not None else 500
                        action = getattr(request.state, "audit_action", "consulta" if request.method in {"GET", "HEAD"} else "alteracao")
                        entity = getattr(request.state, "audit_entity", "requisicao")
                        is_auth_route = request.url.path.startswith("/api/auth/cav4") and not request.url.path.endswith("/logout")
                        is_logout_route = request.url.path.startswith("/api/auth/") and request.url.path.endswith("/logout")
                        if is_logout_route:
                            action = "logout"
                            entity = "sessao"
                        elif is_auth_route:
                            action = "login" if status_code < 400 else "login-falha"
                            entity = "sessao"
                        elif status_code in {401, 403}:
                            action = "acesso-negado"
                        elif status_code == 422:
                            action = "tentativa-invalida"
                        details = {
                            "status_code": status_code,
                            "origem_evento": "servidor",
                            "nivel": getattr(request.state, "audit_level", "essencial"),
                            "user_agent_servidor": (request.headers.get("user-agent") or "")[:512],
                            **getattr(request.state, "audit_details", {}),
                        }
                        if status_code in {401, 403}:
                            details["motivo_resultado"] = "A requisição não foi autorizada."
                        await ActivityLogRepository(audit_session).create(
                            user_id=user_id,
                            action=action,
                            entity=entity,
                            entity_id=getattr(request.state, "audit_entity_id", None),
                            details=details,
                            result="erro" if status_code >= 400 else "sucesso",
                            project_id=getattr(request.state, "audit_project_id", None),
                            correlation_id=request_id,
                            http_method=request.method,
                            route=request.url.path,
                            duration_ms=duration_ms,
                            # Não confiar em X-Forwarded-For sem uma lista explícita de proxies confiáveis.
                            ip_address=request.client.host if request.client else None,
                        )
                except Exception:
                    logger.exception("audit_persist_failed correlation_id=%s", request_id)
            if response is None:
                reset_request_id(context_token)
        if settings.security_headers_enabled:
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
            response.headers["X-Frame-Options"] = "DENY"
            response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
            if settings.environment.lower() == "production":
                response.headers["Strict-Transport-Security"] = "max-age=63072000"
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "request_complete method=%s path=%s status=%s duration_ms=%.2f",
            request.method,
            request.url.path,
            response.status_code,
            (perf_counter() - started_at) * 1000,
            extra={"request_id": request_id, "method": request.method, "path": request.url.path, "status_code": response.status_code, "duration_ms": round((perf_counter() - started_at) * 1000, 2)},
        )
        reset_request_id(context_token)
        return response

    @application.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException):
        request_id = getattr(request.state, "correlation_id", "-")
        log = logger.error if exc.status_code >= 500 else logger.warning
        log(
            "application_error code=%s status_code=%s method=%s path=%s",
            exc.error_code,
            exc.status_code,
            request.method,
            request.url.path,
            extra={"request_id": request_id, "method": request.method, "path": request.url.path, "status_code": exc.status_code, "error_code": exc.error_code},
        )
        return JSONResponse(status_code=exc.status_code, headers={"X-Request-ID": request_id}, content={"error": exc.error_code, "message": exc.message, "details": exc.details, "request_id": request_id})

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        request_id = getattr(request.state, "correlation_id", "-")
        logger.warning(
            "request_validation_failed method=%s path=%s error_count=%s",
            request.method,
            request.url.path,
            len(exc.errors()),
            extra={"request_id": request_id, "method": request.method, "path": request.url.path, "status_code": 422, "error_code": "ValidationError"},
        )
        return JSONResponse(status_code=422, headers={"X-Request-ID": request_id}, content={"error": "ValidationError", "message": "Dados de entrada inválidos", "details": {"fields": exc.errors()}, "request_id": request_id})

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        request_id = getattr(request.state, "correlation_id", "-")
        logger.exception(
            "unhandled_request_error method=%s path=%s error_type=%s",
            request.method,
            request.url.path,
            type(exc).__name__,
            extra={"request_id": request_id, "method": request.method, "path": request.url.path, "status_code": 500, "error_type": type(exc).__name__},
        )
        message = "Erro interno do servidor" if settings.environment.lower() == "production" else str(exc)
        return JSONResponse(
            status_code=500,
            content={
                "error": "InternalError",
                "message": message,
                "details": {},
                "request_id": request_id,
            },
        )

    application.include_router(health_router)
    application.include_router(legacy_health_router)
    application.include_router(cav4_auth_router)
    application.include_router(email_auth_router)

    application.include_router(catalogs_router)
    application.include_router(databricks_router)
    application.include_router(projects_router)
    application.include_router(folders_router)
    application.include_router(platform_router)
    application.include_router(reports_router)
    application.include_router(users_router)
    application.include_router(audit_router)
    application.include_router(servicenow_router)
    return application


app = create_app()
