"""Track active viewers of a network area.

Revision ID: f3b91d85e127
Revises: 5e9a1c7d3b42
Create Date: 2026-12-16
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f3b91d85e127"
down_revision: str | None = "5e9a1c7d3b42"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "a25034"
RUNTIME_ROLE = '"a25034d_aplicacao"'


def upgrade() -> None:
    op.create_table(
        "project_view_presence",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("actor_id", sa.String(length=255), nullable=False),
        sa.Column("actor_key", sa.String(length=80), nullable=False),
        sa.Column("actor_name", sa.String(length=200), nullable=False),
        sa.Column("client_id", sa.String(length=36), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], [f"{SCHEMA}.projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "project_id", "actor_id", "client_id",
            name="uq_project_view_presence_project_actor_client",
        ),
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.create_index(
        "ix_project_view_presence_project_expiry",
        "project_view_presence",
        ["project_id", "expires_at"],
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.create_index(
        "ix_project_view_presence_expires_at",
        "project_view_presence",
        ["expires_at"],
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.execute(
        sa.text(
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE {SCHEMA}.project_view_presence TO {RUNTIME_ROLE}"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            f"REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE {SCHEMA}.project_view_presence FROM {RUNTIME_ROLE}"
        )
    )
    op.drop_index(
        "ix_project_view_presence_expires_at",
        table_name="project_view_presence",
        schema=SCHEMA,
    )
    op.drop_index(
        "ix_project_view_presence_project_expiry",
        table_name="project_view_presence",
        schema=SCHEMA,
    )
    op.drop_table("project_view_presence", schema=SCHEMA)
