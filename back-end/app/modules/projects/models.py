from datetime import datetime

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    responsible_area: Mapped[str] = mapped_column(String(160))
    managers_ids: Mapped[list[str]] = mapped_column(JSON().with_variant(JSONB(), "postgresql"), default=list)
    write_group: Mapped[str] = mapped_column(String(160), default="")
    read_group: Mapped[str] = mapped_column(String(160), default="")
    write_identity_role: Mapped[str] = mapped_column(String(160), default="")
    read_identity_role: Mapped[str] = mapped_column(String(160), default="")
    snow_task_number: Mapped[str] = mapped_column(String(120), default="")
    parent_folder: Mapped[str] = mapped_column(String(500), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(30), default="ativo", index=True)
    participants_ids: Mapped[list[str]] = mapped_column(JSON().with_variant(JSONB(), "postgresql"), default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ServiceNowAreaSequence(Base):
    __tablename__ = "servicenow_area_sequences"
    __table_args__ = (
        UniqueConstraint("prefix", name="uq_servicenow_area_sequences_prefix"),
    )

    area_key: Mapped[str] = mapped_column(String(160), primary_key=True)
    area_name: Mapped[str] = mapped_column(String(160), nullable=False)
    prefix: Mapped[str] = mapped_column(String(20), nullable=False)
    next_number: Mapped[int] = mapped_column(default=1, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ProjectViewPresence(Base):
    __tablename__ = "project_view_presence"
    __table_args__ = (
        UniqueConstraint(
            "project_id", "actor_id", "client_id",
            name="uq_project_view_presence_project_actor_client",
        ),
        Index("ix_project_view_presence_project_expiry", "project_id", "expires_at"),
        Index("ix_project_view_presence_expires_at", "expires_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    actor_id: Mapped[str] = mapped_column(String(255), nullable=False)
    actor_key: Mapped[str] = mapped_column(String(80), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(200), nullable=False)
    client_id: Mapped[str] = mapped_column(String(36), nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ProjectMember(Base):
    """Relação persistida entre um projeto e um usuário com seu papel."""

    __tablename__ = "project_members"

    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True, index=True)
    user_id: Mapped[str] = mapped_column(String(255), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str | None] = mapped_column("role", String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ProjectGroup(Base):
    """Grupo ou role configurado para um projeto, incluindo seu nível de acesso."""

    __tablename__ = "project_groups"
    __table_args__ = (
        CheckConstraint(
            "principal_type IN ('group', 'role')",
            name="ck_project_groups_principal_type",
        ),
        CheckConstraint(
            "access_level IN ('leitura', 'escrita', 'administrador')",
            name="ck_project_groups_access_level",
        ),
        ForeignKeyConstraint(
            ["project_id"], ["projects.id"], ondelete="CASCADE"
        ),
        UniqueConstraint(
            "project_id",
            "principal_type",
            "identifier",
            name="uq_project_groups_project_type_identifier",
        ),
        UniqueConstraint(
            "project_id", "group_id", name="uq_project_groups_project_group"
        ),
        Index("ix_project_groups_project_id", "project_id"),
        Index("ix_project_groups_access_level", "access_level"),
    )

    group_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(36), nullable=False)
    identifier: Mapped[str] = mapped_column(String(256), nullable=False)
    group_name: Mapped[str] = mapped_column(String(256), nullable=False)
    principal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    access_level: Mapped[str] = mapped_column(String(40), nullable=False)
    source: Mapped[str] = mapped_column(
        String(20), default="manual", server_default="manual", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ProjectAccessGroup(Base):
    """Vínculo entre o projeto e seu principal de acesso."""

    __tablename__ = "project_access_groups"
    __table_args__ = (
        ForeignKeyConstraint(
            ["project_id", "group_id"],
            ["project_groups.project_id", "project_groups.group_id"],
            ondelete="CASCADE",
            name="fk_project_access_groups_project_group",
        ),
    )

    project_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    group_id: Mapped[str] = mapped_column(String(36), primary_key=True)


class ProjectFolderAccessSnapshot(Base):
    """Última leitura da ACL da pasta, persistida para consulta sem acessar a rede."""

    __tablename__ = "project_folder_access_snapshots"

    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True
    )
    payload: Mapped[dict] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"), nullable=False
    )
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ProjectFolderAccessMember(Base):
    """Membro do diretório associado a um principal da última ACL sincronizada."""

    __tablename__ = "project_folder_access_members"
    __table_args__ = (
        ForeignKeyConstraint(
            ["project_id"],
            ["project_folder_access_snapshots.project_id"],
            ondelete="CASCADE",
        ),
        Index("ix_project_folder_access_members_entry", "project_id", "entry_key"),
    )

    project_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    entry_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    login: Mapped[str] = mapped_column(String(256), primary_key=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False, default="")
    email: Mapped[str] = mapped_column(String(320), nullable=False, default="")
