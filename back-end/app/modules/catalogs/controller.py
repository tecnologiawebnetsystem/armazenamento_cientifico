import logging
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentUser, require_capabilities
from app.core.authorization import require_capability
from app.core.config import settings
from app.db.session import get_session

from .repository import CatalogsRepository
from .service import CatalogsService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["Catalogs"])

CONFIGURATION_RESOURCES = frozenset(CatalogsRepository.CONFIGURATION_MODELS)

# "Gerenciar módulos" cobre estrutura e segurança; "Gerenciar parâmetros" cobre os cadastros gerais.
MODULE_RESOURCES = frozenset({
    "modules", "menus", "permissions", "profiles", "menu_permissions", "profile_permissions", "profile_modules",
})


def require_configuration_access(user: Any, resource: str) -> None:
    if resource not in CONFIGURATION_RESOURCES:
        raise HTTPException(status_code=404, detail="Recurso de configuração inválido")
    require_capability(user, "configure_modules" if resource in MODULE_RESOURCES else "configure_parameters")


def get_service(session: Annotated[AsyncSession, Depends(get_session)]) -> CatalogsService:
    return CatalogsService(CatalogsRepository(session))


Service = Annotated[CatalogsService, Depends(get_service)]
ConfigurationPayload = Annotated[dict[str, Any], Body()]


@router.get("/catalogos")
async def catalogs(service: Service, _: Annotated[dict, Depends(require_capabilities("read"))]):
    logger.info("catalogs_read")
    return await service.catalogs()


@router.get("/configurations/{resource}")
async def configurations(resource: str, service: Service, user: CurrentUser):
    require_configuration_access(user, resource)
    return await service.configurations(resource)


@router.get("/configuration-parameters/audit-folder")
async def audit_folder_parameter(user: CurrentUser):
    require_capability(user, "configure_parameters")
    environment = settings.environment.strip().lower()
    source = "local" if environment in {"development", "dev", "local"} else "aws"
    return {
        "name": "AUDIT_FOLDER",
        "value": settings.audit_folder or None,
        "environment": environment,
        "source": source,
    }


@router.post("/configurations/{resource}")
async def create_configuration(resource: str, service: Service, user: CurrentUser, payload: ConfigurationPayload):
    require_configuration_access(user, resource)
    return await service.create_configuration(resource, payload)


@router.patch("/configurations/{resource}/{identifier}")
async def update_configuration(resource: str, identifier: str, service: Service, user: CurrentUser, payload: ConfigurationPayload):
    require_configuration_access(user, resource)
    return await service.update_configuration(resource=resource, identifier=identifier, data=payload, current_user=user)


@router.delete("/configurations/{resource}/{identifier}")
async def delete_configuration(resource: str, identifier: str, service: Service, user: CurrentUser):
    require_configuration_access(user, resource)
    await service.delete_configuration(resource, identifier)
    return {"deleted": True}
