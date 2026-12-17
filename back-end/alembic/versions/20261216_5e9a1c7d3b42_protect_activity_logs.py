"""Protect audit records from normal application mutations.

Revision ID: 5e9a1c7d3b42
Revises: a7c1d93f4b20
Create Date: 2026-12-16
"""
from collections.abc import Sequence

from alembic import op

revision: str = "5e9a1c7d3b42"
down_revision: str | None = "a7c1d93f4b20"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "a25034"
RUNTIME_ROLE = '"a25034d_aplicacao"'


def upgrade() -> None:
    op.execute(
        f"""
        CREATE OR REPLACE FUNCTION {SCHEMA}.reject_activity_log_mutation()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            RAISE EXCEPTION 'activity_logs is append-only; operation % is forbidden', TG_OP
                USING ERRCODE = '55000';
        END;
        $$
        """
    )
    op.execute(
        f"""
        CREATE TRIGGER activity_logs_reject_row_mutation
        BEFORE UPDATE OR DELETE ON {SCHEMA}.activity_logs
        FOR EACH ROW EXECUTE FUNCTION {SCHEMA}.reject_activity_log_mutation()
        """
    )
    op.execute(
        f"""
        CREATE TRIGGER activity_logs_reject_truncate
        BEFORE TRUNCATE ON {SCHEMA}.activity_logs
        FOR EACH STATEMENT EXECUTE FUNCTION {SCHEMA}.reject_activity_log_mutation()
        """
    )
    op.execute(
        f"REVOKE UPDATE, DELETE, TRUNCATE ON TABLE {SCHEMA}.activity_logs FROM {RUNTIME_ROLE}"
    )
    op.execute(
        f"GRANT SELECT, INSERT ON TABLE {SCHEMA}.activity_logs TO {RUNTIME_ROLE}"
    )


def downgrade() -> None:
    op.execute(
        f"DROP TRIGGER IF EXISTS activity_logs_reject_truncate ON {SCHEMA}.activity_logs"
    )
    op.execute(
        f"DROP TRIGGER IF EXISTS activity_logs_reject_row_mutation ON {SCHEMA}.activity_logs"
    )
    op.execute(f"DROP FUNCTION IF EXISTS {SCHEMA}.reject_activity_log_mutation()")
