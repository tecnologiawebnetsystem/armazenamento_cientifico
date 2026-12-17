import hashlib
import json
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import and_, desc, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import mask_sensitive
from app.modules.projects.models import Project
from app.modules.users.models import User

from .models import ActivityLog

INTEGRITY_KEY = "_integridade"
GENESIS_HASH = "0" * 64


def _database_datetime(value: datetime) -> datetime:
    """Normaliza para UTC com fuso; uma data sem tzinfo é tratada como UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _calculate_event_hash(event: dict[str, object], previous_hash: str) -> str:
    canonical = json.dumps(
        {"evento": event, "hash_anterior": previous_hash},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class ActivityLogRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, *, user_id: str, action: str, entity: str, entity_id: str | None, details: dict[str, object], result: str, correlation_id: str | None = None, http_method: str | None = None, route: str | None = None, duration_ms: float | None = None, ip_address: str | None = None, project_id: str | None = None, commit: bool = True) -> ActivityLog:
        if self.session.get_bind().dialect.name == "postgresql":
            # Serializa a sequência do hash entre processos sem depender de estado em memória.
            await self.session.execute(text("SELECT pg_advisory_xact_lock(642855824)"))

        resolved_user_id = user_id if user_id and await self.session.scalar(select(User.user_id).where(User.user_id == user_id)) else None
        safe_details = mask_sensitive(details)
        if not isinstance(safe_details, dict):
            safe_details = {}
        safe_details.pop(INTEGRITY_KEY, None)
        if resolved_user_id is None and user_id:
            safe_details = {**safe_details, "usuario_auditoria_nao_localizado": user_id}

        previous_details = await self.session.scalar(
            select(ActivityLog.details).order_by(desc(ActivityLog.created_at), desc(ActivityLog.id)).limit(1)
        )
        previous_hash = GENESIS_HASH
        previous_sequence = 0
        if previous_details:
            try:
                previous_payload = json.loads(previous_details)
                previous_integrity = previous_payload.get(INTEGRITY_KEY, {})
                previous_hash = previous_integrity.get("hash_evento", GENESIS_HASH)
                previous_sequence = int(previous_integrity.get("sequencia", 0))
            except (TypeError, ValueError, AttributeError):
                previous_hash = GENESIS_HASH
                previous_sequence = 0

        sequence = previous_sequence + 1
        stored_entity_id = entity_id
        if stored_entity_id and len(stored_entity_id) > 36:
            safe_details["_identificador_original_servidor"] = stored_entity_id
            stored_entity_id = stored_entity_id[:36]
        stored_route = route
        if stored_route and len(stored_route) > 255:
            safe_details["_rota_original_servidor"] = stored_route
            stored_route = stored_route[:255]
        resolved_project_id = project_id if project_id and await self.session.scalar(select(Project.id).where(Project.id == project_id)) else None
        created_at = _database_datetime(datetime.now(UTC))
        event: dict[str, object] = {
            "id": str(uuid4()),
            "user_id": resolved_user_id,
            "action": action,
            "entity": entity,
            "entity_id": stored_entity_id,
            "details": safe_details,
            "result": "sucesso" if result == "success" else result,
            "correlation_id": correlation_id,
            "http_method": http_method,
            "route": stored_route,
            "duration_ms": duration_ms,
            "ip_address": ip_address,
            "project_id": resolved_project_id,
            "created_at": created_at.isoformat(),
            "sequence": sequence,
        }
        event_hash = _calculate_event_hash(event, previous_hash)
        stored_details = {
            **safe_details,
            INTEGRITY_KEY: {
                "algoritmo": "sha256",
                "versao": 1,
                "sequencia": sequence,
                "hash_anterior": previous_hash,
                "hash_evento": event_hash,
            },
        }
        log = ActivityLog(
            id=str(event["id"]),
            user_id=resolved_user_id,
            action=action,
            entity=entity,
            entity_id=stored_entity_id,
            details=json.dumps(stored_details, ensure_ascii=False, default=str),
            result=str(event["result"]),
            correlation_id=correlation_id,
            http_method=http_method,
            route=stored_route,
            duration_ms=duration_ms,
            ip_address=ip_address,
            project_id=resolved_project_id,
            created_at=created_at,
        )
        self.session.add(log)
        await self.session.flush()
        if commit:
            await self.session.commit()
        return log

    async def list_page(
        self,
        *,
        page: int,
        limit: int,
        query: str | None = None,
        user_id: str | None = None,
        action: str | None = None,
        entity: str | None = None,
        project_id: str | None = None,
        project_name: str | None = None,
        result: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        source: str | None = None,
    ) -> tuple[list[dict], int]:
        filters = []
        if query:
            term = f"%{query.strip()}%"
            filters.append(or_(ActivityLog.user_id.ilike(term), ActivityLog.action.ilike(term), ActivityLog.entity.ilike(term), ActivityLog.entity_id.ilike(term), ActivityLog.route.ilike(term), ActivityLog.details.ilike(term)))
        if user_id:
            filters.append(ActivityLog.user_id == user_id)
        if action:
            filters.append(ActivityLog.action == action)
        if entity:
            filters.append(ActivityLog.entity == entity)
        if project_id:
            filters.append(ActivityLog.project_id == project_id)
        if project_name:
            project_term = f"%{project_name.strip()}%"
            # Alguns eventos antigos, como consultas ao mapa de acessos,
            # registram o nome apenas nos detalhes e não em project_id.
            filters.append(or_(Project.name.ilike(project_term), ActivityLog.details.ilike(project_term)))
        if result == "sucesso":
            filters.append(ActivityLog.result.in_(("sucesso", "success")))
        elif result:
            filters.append(ActivityLog.result == result)
        if source == "servidor":
            filters.append(ActivityLog.details.ilike('%"origem_evento"%servidor%'))
        elif source == "interface":
            filters.append(ActivityLog.details.ilike('%"origem_evento"%interface%'))
        elif source == "legado":
            filters.append(~ActivityLog.details.ilike('%"origem_evento"%'))
        if date_from:
            filters.append(ActivityLog.created_at >= _database_datetime(date_from))
        if date_to:
            filters.append(ActivityLog.created_at <= _database_datetime(date_to))
        predicate = and_(*filters) if filters else None

        # Join com User para resolver userName e userEmail
        joined_query = select(ActivityLog, User.user_id.label("_user_name"), Project.name.label("_project_name")).outerjoin(
            User, ActivityLog.user_id == User.user_id
        ).outerjoin(Project, ActivityLog.project_id == Project.id).order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())

        count_query = select(func.count(ActivityLog.id)).select_from(ActivityLog).outerjoin(Project, ActivityLog.project_id == Project.id)

        if predicate is not None:
            joined_query = joined_query.where(predicate)
            count_query = count_query.where(predicate)

        total = int((await self.session.scalar(count_query)) or 0)
        results = await self.session.execute(joined_query.offset((page - 1) * limit).limit(limit))
        rows = []
        for log, user_name, project_name_value in results:
            log_dict = {
                "id": log.id,
                "user_id": log.user_id,
                "user_name": user_name,
                "user_email": None,
                "action": log.action,
                "entity": log.entity,
                "entity_id": log.entity_id,
                "details": log.details,
                "result": log.result,
                "correlation_id": log.correlation_id,
                "http_method": log.http_method,
                "route": log.route,
                "duration_ms": log.duration_ms,
                "ip_address": log.ip_address,
                "project_id": log.project_id,
                "project_name": project_name_value,
                "created_at": log.created_at,
            }
            rows.append(log_dict)

        return rows, total

    async def list(self, limit: int = 100) -> list[ActivityLog]:
        rows, _ = await self.list_page(page=1, limit=limit)
        return rows

    async def verify_integrity(self, limit: int = 1000) -> dict[str, object]:
        result = await self.session.scalars(
            select(ActivityLog)
            .order_by(desc(ActivityLog.created_at), desc(ActivityLog.id))
            .limit(limit)
        )
        logs = list(result.all())[::-1]
        previous_hash: str | None = None
        previous_sequence: int | None = None
        first_sequence: int | None = None
        verified = 0
        legacy = 0
        mismatches = 0
        chain_started = False

        for log in logs:
            try:
                details = json.loads(log.details or "{}")
            except (TypeError, ValueError):
                details = {}
            integrity = details.pop(INTEGRITY_KEY, None) if isinstance(details, dict) else None
            if not isinstance(integrity, dict):
                legacy += 1
                if chain_started:
                    mismatches += 1
                continue

            chain_started = True
            try:
                sequence = int(integrity["sequencia"])
                stored_previous_hash = str(integrity["hash_anterior"])
                stored_hash = str(integrity["hash_evento"])
            except (KeyError, TypeError, ValueError):
                mismatches += 1
                continue

            if first_sequence is None:
                first_sequence = sequence
            if previous_hash is not None and stored_previous_hash != previous_hash:
                mismatches += 1
            if previous_sequence is not None and sequence != previous_sequence + 1:
                mismatches += 1

            event: dict[str, object] = {
                "id": log.id,
                "user_id": log.user_id,
                "action": log.action,
                "entity": log.entity,
                "entity_id": log.entity_id,
                "details": details,
                "result": "sucesso" if log.result == "success" else log.result,
                "correlation_id": log.correlation_id,
                "http_method": log.http_method,
                "route": log.route,
                "duration_ms": log.duration_ms,
                "ip_address": log.ip_address,
                "project_id": log.project_id,
                "created_at": _database_datetime(log.created_at).isoformat(),
                "sequence": sequence,
            }
            if _calculate_event_hash(event, stored_previous_hash) != stored_hash:
                mismatches += 1
            verified += 1
            previous_hash = stored_hash
            previous_sequence = sequence

        if verified == 0:
            status = "sem_eventos_encadeados"
        else:
            status = "valido" if mismatches == 0 else "divergente"
        coverage = "completa_desde_ativacao" if first_sequence == 1 else "janela_recente"
        return {
            "status": status,
            "verified_events": verified,
            "legacy_events": legacy,
            "mismatches": mismatches,
            "requested_limit": limit,
            "scanned_events": len(logs),
            "coverage": coverage,
            "first_sequence": first_sequence,
        }
