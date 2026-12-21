import hashlib
import re
import unicodedata
from datetime import UTC, datetime
from uuid import uuid4

from app.core.exceptions import ConflictException
from app.modules.projects.models import (
    Project,
    ProjectAccessGroup,
    ProjectGroup,
    ProjectMember,
)
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import (
    AccessGroupCreate,
    AccessGroupPatch,
    ProjectCreate,
    ProjectPatch,
)


class ProjectService:
    def __init__(self, repository: ProjectRepository, audit_folder: str = ""):
        self.repository = repository
        self.audit_folders = [
            folder.strip()
            for folder in audit_folder.replace(";", ",").split(",")
            if folder.strip()
        ]

    @staticmethod
    def _area_prefix_candidates(area_key: str) -> list[str]:
        normalized = unicodedata.normalize("NFKD", area_key).encode("ascii", "ignore").decode()
        normalized = re.sub(r"[^A-Za-z0-9]", "", normalized).upper() or "AREA"
        max_prefix_length = 20
        candidates = [
            normalized[:length]
            for length in range(min(3, len(normalized)), min(len(normalized), max_prefix_length) + 1)
        ]
        digest = hashlib.sha256(area_key.casefold().encode("utf-8")).hexdigest().upper()
        stem = normalized[:12]
        candidates.extend(f"{stem}{digest[:length]}" for length in range(3, 9))
        return list(dict.fromkeys(candidates))

    async def preview_project_code(self, area_key: str, area_name: str) -> str:
        area_key = area_key.strip().upper()
        area_name = area_name.strip()
        if not area_key or not area_name:
            raise ValueError("A área responsável do ServiceNow não foi informada")
        prefix, next_number = await self.repository.preview_area_code(
            area_key, area_name, self._area_prefix_candidates(area_key)
        )
        return f"{prefix}-{next_number:04d}"

    def _validate_parent_folder(self, parent_folder: str | None) -> None:
        if not self.audit_folders:
            return

        def normalize(path: str) -> str:
            return path.strip().replace("/", "\\").rstrip("\\").casefold()

        requested_path = normalize(parent_folder or "")
        is_allowed = any(
            requested_path == normalize(folder)
            or requested_path.startswith(f"{normalize(folder)}\\")
            for folder in self.audit_folders
        )
        if not is_allowed:
            allowed_folders = "; ".join(self.audit_folders)
            raise ValueError(
                "O caminho da pasta mãe deve estar dentro da pasta permitida "
                f"configurada em AUDIT_FOLDER ({allowed_folders})."
            )

    async def list_projects(self, user_id: str, role: str) -> list[Project]:
        return await self.repository.list_visible(user_id, role)

    async def storage_by_project_ids(self, project_ids: list[str]) -> dict[str, int]:
        return await self.repository.storage_by_project_ids(project_ids)

    async def effective_member_counts(self, project_ids: list[str]) -> dict[str, int]:
        return await self.repository.effective_member_counts(project_ids)

    async def ensure_code_available(self, code: str) -> None:
        if await self.repository.find_by_code(code):
            raise ConflictException("Código de projeto já existente")

    async def create_project(self, data: ProjectCreate) -> Project:
        self._validate_parent_folder(data.pastaMae)
        area_key = data.areaResponsavelId.strip().upper()
        area_name = data.areaResponsavel.strip()
        if not area_key or not area_name:
            raise ValueError("A área responsável do ServiceNow não foi informada")
        prefix, number = await self.repository.allocate_area_code(
            area_key, area_name, self._area_prefix_candidates(area_key)
        )
        generated_code = f"{prefix}-{number:04d}"
        await self.ensure_code_available(generated_code)
        now = datetime.now(UTC).replace(tzinfo=None)
        project = Project(
            id=str(uuid4()),
            name=data.nome,
            code=generated_code,
            responsible_area=area_name,
            managers_ids=data.gestoresIds,
            description=data.descricao,
            status=data.status,
            participants_ids=data.participantesIds,
            write_group="",
            read_group="",
            write_identity_role="",
            read_identity_role="",
            snow_task_number=data.numeroTarefaSnow,
            parent_folder=data.pastaMae,
            created_at=now,
            updated_at=now,
        )
        await self.repository.add(project)

        principals = list(data.gruposAcesso)
        for access_level, values, principal_type in (
            ("leitura", data.grupoAdLeitura, "group"),
            ("escrita", data.grupoAdEscrita, "group"),
            ("leitura", data.roleIdentidadeLeitura, "role"),
            ("escrita", data.roleIdentidadeEscrita, "role"),
        ):
            principals.extend(
                AccessGroupCreate(
                    groupName=value.strip(),
                    identifier=value.strip(),
                    principalType=principal_type,
                    accessLevel=access_level,
                )
                for value in values.split(",")
                if value.strip()
            )

        seen: set[tuple[str, str]] = set()
        for group_data in principals:
            key = (
                group_data.principalType,
                group_data.identifier.casefold(),
            )
            if key in seen:
                continue
            seen.add(key)
            await self._add_access_group(project.id, group_data, now)

        await self.repository.commit()
        return project

    async def update_project(self, project_id: str, data: ProjectPatch) -> Project:
        project = await self.repository.find_by_id(project_id)
        if not project:
            raise LookupError("Projeto não encontrado")
        if data.pastaMae is not None:
            self._validate_parent_folder(data.pastaMae)
        values = {
            "name": data.nome,
            "responsible_area": data.areaResponsavel,
            "parent_folder": data.pastaMae,
            "description": data.descricao,
            "status": data.status,
        }
        for key, value in values.items():
            if value is not None:
                setattr(project, key, value)
        project.updated_at = datetime.now(UTC).replace(tzinfo=None)
        await self.repository.commit()
        return project

    async def delete_project(self, project_id: str) -> bool:
        project = await self.repository.find_by_id(project_id)
        if not project:
            return False
        await self.repository.delete(project)
        await self.repository.commit()
        return True

    async def get_project(self, project_id: str) -> Project | None:
        return await self.repository.find_by_id(project_id)

    async def can_view(self, project_id: str, user_id: str, role: str) -> bool:
        return await self.repository.can_view(project_id, user_id, role)

    async def list_areas(self):
        return await self.repository.list_active_areas()

    async def list_members(self, project_id: str):
        return await self.repository.list_members(project_id)

    async def search_responsible_candidates(self, search: str):
        return await self.repository.search_responsible_candidates(search)

    async def search_member_candidates(self, project_id: str, search: str):
        return await self.repository.search_member_candidates(project_id, search)

    async def add_member(self, project_id: str, user_id: str, role: str) -> ProjectMember:
        if not await self.repository.find_by_id(project_id):
            raise LookupError("Área de rede não encontrada")
        user_data = await self.repository.find_user_with_profile(user_id)
        if not user_data:
            raise LookupError("Usuário não encontrado")
        if await self.repository.find_member(project_id, user_id):
            raise ConflictException("Este usuário já possui acesso a esta área de rede")
        member = ProjectMember(
            project_id=project_id,
            user_id=user_id,
            role=role.strip(),
            created_at=datetime.now(UTC).replace(tzinfo=None),
        )
        await self.repository.add_member(member)
        await self.repository.commit()
        return member

    async def update_member(self, project_id: str, user_id: str, role: str) -> ProjectMember:
        member = await self.repository.find_member(project_id, user_id)
        if not member:
            raise LookupError("Membro não encontrado nesta área de rede")
        member.role = role.strip()
        await self.repository.commit()
        return member

    async def delete_member(self, project_id: str, user_id: str) -> bool:
        member = await self.repository.find_member(project_id, user_id)
        if not member:
            return False
        await self.repository.delete_member(member)
        await self.repository.commit()
        return True

    async def list_users_by_ids(self, user_ids: list[str]):
        return await self.repository.list_users_by_ids(user_ids)

    # ── Project groups and associations ──────────────────────────────

    async def list_access_groups(
        self, project_id: str, access_level: str | None = None
    ) -> list[tuple[ProjectGroup, ProjectAccessGroup]]:
        return await self.repository.list_access_groups(project_id, access_level)

    async def get_folder_access_snapshot(self, project_id: str) -> dict | None:
        return await self.repository.get_folder_access_snapshot(project_id)

    async def search_catalog_groups(self, principal_type: str, search: str) -> list[ProjectGroup]:
        return await self.repository.search_catalog_groups(principal_type, search)

    async def _add_access_group(
        self, project_id: str, data: AccessGroupCreate, now: datetime
    ) -> tuple[ProjectGroup, ProjectAccessGroup]:
        normalized_identifier = data.identifier.strip()
        for group, _association in await self.repository.list_access_groups(project_id):
            if (
                group.principal_type == data.principalType
                and group.identifier.casefold() == normalized_identifier.casefold()
            ):
                raise ConflictException("Este principal já está vinculado a este projeto")

        principal = await self.repository.find_catalog_group(
            project_id, data.principalType, normalized_identifier
        )
        if principal is None:
            principal = ProjectGroup(
                group_id=str(uuid4()),
                project_id=project_id,
                identifier=normalized_identifier,
                group_name=data.groupName.strip(),
                principal_type=data.principalType,
                access_level=data.accessLevel,
                source="manual",
                created_at=now,
                updated_at=now,
            )
            await self.repository.add_project_group(principal)
        else:
            principal.group_name = data.groupName.strip()
            principal.access_level = data.accessLevel
            principal.source = "manual"
            principal.updated_at = now

        association = ProjectAccessGroup(
            project_id=project_id,
            group_id=principal.group_id,
        )
        await self.repository.add_access_group(association)
        return principal, association

    async def create_access_group(
        self, project_id: str, data: AccessGroupCreate
    ) -> tuple[ProjectGroup, ProjectAccessGroup]:
        project = await self.repository.find_by_id(project_id)
        if not project:
            raise LookupError("Projeto não encontrado")
        now = datetime.now(UTC).replace(tzinfo=None)
        result = await self._add_access_group(project_id, data, now)
        await self.repository.commit()
        return result

    async def update_access_group(
        self, project_id: str, access_group_id: str, data: AccessGroupPatch
    ) -> tuple[ProjectGroup, ProjectAccessGroup]:
        result = await self.repository.find_access_group_by_id(project_id, access_group_id)
        if not result:
            raise LookupError("Principal de acesso não encontrado neste projeto")
        principal, association = result
        updated_type = data.principalType or principal.principal_type
        updated_identifier = (data.identifier or principal.identifier).strip()
        for other, _link in await self.repository.list_access_groups(project_id):
            if other.group_id == principal.group_id:
                continue
            if (
                other.principal_type == updated_type
                and other.identifier.casefold() == updated_identifier.casefold()
            ):
                raise ConflictException("Este principal já está vinculado a este projeto")
        if data.groupName is not None:
            principal.group_name = data.groupName.strip()
        principal.identifier = updated_identifier
        principal.principal_type = updated_type
        if data.accessLevel is not None:
            principal.access_level = data.accessLevel
        principal.updated_at = datetime.now(UTC).replace(tzinfo=None)
        await self.repository.commit()
        return principal, association

    async def delete_access_group(self, project_id: str, access_group_id: str) -> bool:
        result = await self.repository.find_access_group_by_id(project_id, access_group_id)
        if not result:
            return False
        await self.repository.delete_access_group(result[0], result[1])
        await self.repository.commit()
        return True
