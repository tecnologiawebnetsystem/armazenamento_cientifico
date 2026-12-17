from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .models import ServiceNowQueryLog, ServiceNowRitmPresence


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


class ServiceNowPresenceRepository:
    lease_seconds = 20

    def __init__(self, session: AsyncSession):
        self.session = session

    async def heartbeat(
        self,
        *,
        ritm_number: str,
        actor_id: str,
        actor_key: str,
        actor_name: str,
        client_id: str,
    ) -> list[dict[str, str]]:
        now = datetime.now(UTC)
        expires_at = now + timedelta(seconds=self.lease_seconds)
        await self.session.execute(
            delete(ServiceNowRitmPresence).where(ServiceNowRitmPresence.expires_at <= now)
        )
        criteria = (
            ServiceNowRitmPresence.ritm_number == ritm_number,
            ServiceNowRitmPresence.actor_id == actor_id,
            ServiceNowRitmPresence.client_id == client_id,
        )
        updated = await self.session.execute(
            update(ServiceNowRitmPresence)
            .where(*criteria)
            .values(actor_key=actor_key[:80], actor_name=actor_name[:200], last_seen_at=now, expires_at=expires_at)
        )
        if not updated.rowcount:
            self.session.add(ServiceNowRitmPresence(
                id=str(uuid4()),
                ritm_number=ritm_number,
                actor_id=actor_id[:255],
                actor_key=actor_key[:80],
                actor_name=actor_name[:200],
                client_id=client_id,
                last_seen_at=now,
                expires_at=expires_at,
            ))
            try:
                await self.session.commit()
            except IntegrityError:
                await self.session.rollback()
                await self.session.execute(
                    update(ServiceNowRitmPresence)
                    .where(*criteria)
                    .values(actor_key=actor_key[:80], actor_name=actor_name[:200], last_seen_at=now, expires_at=expires_at)
                )
                await self.session.commit()
        else:
            await self.session.commit()
        return await self.list_other_analysts(ritm_number=ritm_number, current_actor_id=actor_id)

    async def list_other_analysts(
        self, *, ritm_number: str, current_actor_id: str
    ) -> list[dict[str, str]]:
        now = datetime.now(UTC)
        rows = await self.session.scalars(
            select(ServiceNowRitmPresence)
            .where(
                ServiceNowRitmPresence.ritm_number == ritm_number,
                ServiceNowRitmPresence.expires_at > now,
                ServiceNowRitmPresence.actor_id != current_actor_id,
            )
            .order_by(ServiceNowRitmPresence.last_seen_at.desc())
        )
        analysts: dict[str, dict[str, str]] = {}
        for row in rows:
            analysts.setdefault(row.actor_id, {"key": row.actor_key, "name": row.actor_name})
        return list(analysts.values())

    async def leave(self, *, ritm_number: str, actor_id: str, client_id: str) -> None:
        await self.session.execute(
            delete(ServiceNowRitmPresence).where(
                ServiceNowRitmPresence.ritm_number == ritm_number,
                ServiceNowRitmPresence.actor_id == actor_id,
                ServiceNowRitmPresence.client_id == client_id,
            )
        )
        await self.session.commit()
