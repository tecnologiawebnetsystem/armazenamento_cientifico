import logging
from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.api.dependencies import CurrentUser
from app.core.authorization import ensure_role

from .schemas import DatabricksQueryRequest, DatabricksRecordsResponse
from .service import get_databricks_records

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/databricks", tags=["Databricks"])


def _safe_audit_ritm(value: str | None) -> str | None:
    if not value:
        return None
    safe_value = "".join(
        character
        for character in value.strip()
        if ord(character) >= 0x20 and not 0x7F <= ord(character) <= 0x9F
    )
    return safe_value[:128] or None


@router.get("/records", response_model=DatabricksRecordsResponse)
async def get_records_route(
    request: Request,
    current_user: CurrentUser,
    ritm: Annotated[str | None, Query(max_length=128)] = None,
) -> DatabricksRecordsResponse:
    ensure_role(current_user, "admin", "analista")
    request.state.audit_action = "databricks_records_read"
    request.state.audit_entity = "databricks_records"
    request.state.audit_entity_id = _safe_audit_ritm(ritm)

    result = await get_databricks_records(ritm)
    logger.info("databricks_query_succeeded rows=%s", len(result["rows"]))
    return DatabricksRecordsResponse(**result)


@router.post("/query", response_model=DatabricksRecordsResponse)
async def run_query_route(
    request: Request,
    current_user: CurrentUser,
    payload: DatabricksQueryRequest,
) -> DatabricksRecordsResponse:
    ensure_role(current_user, "admin", "analista")
    request.state.audit_action = "databricks_records_read"
    request.state.audit_entity = "databricks_records"
    request.state.audit_entity_id = _safe_audit_ritm(payload.ritm) or "sql_query"

    result = await get_databricks_records(payload.ritm, payload.sql)
    logger.info("databricks_query_succeeded rows=%s", len(result["rows"]))
    return DatabricksRecordsResponse(**result)
