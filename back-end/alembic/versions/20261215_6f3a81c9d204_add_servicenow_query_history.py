"""Persist ServiceNow RITM query attempts.

Revision ID: 6f3a81c9d204
Revises: 2bf96c1a3d47
Create Date: 2026-12-15
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "6f3a81c9d204"
down_revision: str | None = "2bf96c1a3d47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "a25034"
RUNTIME_ROLE = '"a25034d_aplicacao"'


def upgrade() -> None:
    op.create_table(
        "servicenow_query_logs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("ritm_number", sa.String(length=32), nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("correlation_id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        schema=SCHEMA,
        if_not_exists=True,
    )
    for column in ("ritm_number", "status", "correlation_id", "created_at"):
        op.create_index(
            f"ix_servicenow_query_logs_{column}",
            "servicenow_query_logs",
            [column],
            schema=SCHEMA,
            if_not_exists=True,
        )
    op.execute(
        sa.text(
            f"GRANT SELECT, INSERT ON TABLE {SCHEMA}.servicenow_query_logs TO {RUNTIME_ROLE}"
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            f"REVOKE SELECT, INSERT ON TABLE {SCHEMA}.servicenow_query_logs FROM {RUNTIME_ROLE}"
        )
    )
    for column in ("ritm_number", "status", "correlation_id", "created_at"):
        op.drop_index(
            f"ix_servicenow_query_logs_{column}",
            table_name="servicenow_query_logs",
            schema=SCHEMA,
        )
    op.drop_table("servicenow_query_logs", schema=SCHEMA)
