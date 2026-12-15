import logging
from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.api.dependencies import CurrentUser
from app.core.authorization import ensure_role

from .schemas import DatabricksRecordsResponse
from .service import get_first_ten_records

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/databricks", tags=["Databricks"])


@router.get("/records", response_model=DatabricksRecordsResponse)
async def get_records_route(
    request: Request,
    current_user: CurrentUser,
    ritm: Annotated[str | None, Query(max_length=128)] = None,
) -> DatabricksRecordsResponse:
    ensure_role(current_user, "admin", "analista")
    request.state.audit_action = "databricks_records_read"
    request.state.audit_entity = "databricks_records"
    request.state.audit_entity_id = ritm.strip()[:128] if ritm else None

    result = await get_first_ten_records(ritm)
    logger.info("databricks_query_succeeded rows=%s", len(result["rows"]))
    return DatabricksRecordsResponse(**result)
