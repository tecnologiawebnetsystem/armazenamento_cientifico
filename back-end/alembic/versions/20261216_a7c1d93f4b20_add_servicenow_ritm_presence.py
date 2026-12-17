"""Track active viewers of a ServiceNow RITM.

Revision ID: a7c1d93f4b20
Revises: 6f3a81c9d204
Create Date: 2026-12-16
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a7c1d93f4b20"
down_revision: str | None = "6f3a81c9d204"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "a25034"
RUNTIME_ROLE = '"a25034d_aplicacao"'


def upgrade() -> None:
    op.create_table(
        "servicenow_ritm_presence",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("ritm_number", sa.String(length=32), nullable=False),
        sa.Column("actor_id", sa.String(length=255), nullable=False),
        sa.Column("actor_key", sa.String(length=80), nullable=False),
        sa.Column("actor_name", sa.String(length=200), nullable=False),
        sa.Column("client_id", sa.String(length=36), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "ritm_number", "actor_id", "client_id",
            name="uq_servicenow_ritm_presence_ritm_actor_client",
        ),
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.create_index(
        "ix_servicenow_ritm_presence_ritm_expiry",
        "servicenow_ritm_presence",
        ["ritm_number", "expires_at"],
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.create_index(
        "ix_servicenow_ritm_presence_expires_at",
        "servicenow_ritm_presence",
        ["expires_at"],
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.execute(
        sa.text(
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE {SCHEMA}.servicenow_ritm_presence TO {RUNTIME_ROLE}"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            f"REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE {SCHEMA}.servicenow_ritm_presence FROM {RUNTIME_ROLE}"
        )
    )
    op.drop_index(
        "ix_servicenow_ritm_presence_expires_at",
        table_name="servicenow_ritm_presence",
        schema=SCHEMA,
    )
    op.drop_index(
        "ix_servicenow_ritm_presence_ritm_expiry",
        table_name="servicenow_ritm_presence",
        schema=SCHEMA,
    )
    op.drop_table("servicenow_ritm_presence", schema=SCHEMA)
