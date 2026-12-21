"""Add per-ServiceNow-area project code sequences.

Revision ID: 1a2b3c4d5e6f
Revises: f3b91d85e127
Create Date: 2026-12-21
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "1a2b3c4d5e6f"
down_revision: str | None = "f3b91d85e127"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "a25034"
RUNTIME_ROLE = '"a25034d_aplicacao"'


def upgrade() -> None:
    op.create_table(
        "servicenow_area_sequences",
        sa.Column("area_key", sa.String(length=160), nullable=False),
        sa.Column("area_name", sa.String(length=160), nullable=False),
        sa.Column("prefix", sa.String(length=20), nullable=False),
        sa.Column("next_number", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("area_key"),
        sa.UniqueConstraint("prefix", name="uq_servicenow_area_sequences_prefix"),
        schema=SCHEMA,
        if_not_exists=True,
    )
    op.execute(
        sa.text(
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "
            f"{SCHEMA}.servicenow_area_sequences TO {RUNTIME_ROLE}"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            f"REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "
            f"{SCHEMA}.servicenow_area_sequences FROM {RUNTIME_ROLE}"
        )
    )
    op.drop_table("servicenow_area_sequences", schema=SCHEMA)
