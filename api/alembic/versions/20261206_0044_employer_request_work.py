"""employer requests become work items: who handles one, when the next step is due, a working note,
and whether the team has been told about it

Revision ID: 0044
Revises: 0043
Create Date: 2026-12-06
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0044"
down_revision: str | None = "0043"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "employer_requests",
        sa.Column("assignee_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
    )
    op.add_column("employer_requests", sa.Column("next_action_on", sa.Date(), nullable=True))
    op.add_column("employer_requests", sa.Column("staff_note", sa.Text(), nullable=True))
    op.add_column(
        "employer_requests", sa.Column("staff_notified_at", sa.DateTime(timezone=True), nullable=True)
    )
    # requests that came in before the notice existed are not announced now, months late
    op.execute("UPDATE employer_requests SET staff_notified_at = now()")
    op.create_index("ix_employer_requests_status", "employer_requests", ["status"])
    op.create_index("ix_employer_requests_assignee_id", "employer_requests", ["assignee_id"])


def downgrade() -> None:
    op.drop_index("ix_employer_requests_assignee_id", table_name="employer_requests")
    op.drop_index("ix_employer_requests_status", table_name="employer_requests")
    op.drop_column("employer_requests", "staff_notified_at")
    op.drop_column("employer_requests", "staff_note")
    op.drop_column("employer_requests", "next_action_on")
    op.drop_column("employer_requests", "assignee_id")
