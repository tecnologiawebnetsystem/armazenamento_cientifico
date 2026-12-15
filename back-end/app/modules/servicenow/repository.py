from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import ServiceNowQueryLog


class ServiceNowRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def record_query(self, *, ritm_number: str, actor: str, status: str, duration_ms: int, message: str, correlation_id: str) -> ServiceNowQueryLog:
        record = ServiceNowQueryLog(
            id=str(uuid4()),
            ritm_number=ritm_number,
            actor=actor[:255] or "Usuário não identificado",
            status=status,
            duration_ms=max(0, duration_ms),
            message=message[:2000],
            correlation_id=correlation_id,
            created_at=datetime.now(UTC),
        )
        self.session.add(record)
        await self.session.commit()
        return record

    async def list_queries(self, *, page: int, limit: int, ritm_number: str | None = None) -> tuple[list[ServiceNowQueryLog], int]:
        statement = select(ServiceNowQueryLog)
        count_statement = select(func.count(ServiceNowQueryLog.id))
        if ritm_number:
            statement = statement.where(ServiceNowQueryLog.ritm_number == ritm_number)
            count_statement = count_statement.where(ServiceNowQueryLog.ritm_number == ritm_number)
        total = int((await self.session.scalar(count_statement)) or 0)
        result = await self.session.scalars(
            statement.order_by(ServiceNowQueryLog.created_at.desc(), ServiceNowQueryLog.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        return list(result.all()), total
