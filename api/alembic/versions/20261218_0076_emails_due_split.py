"""Emails: the worker's queue read from two indexes, event letters before newsletter letters

Revision ID: 0076
Revises: 0075
Create Date: 2026-12-18
"""

import sqlalchemy as sa
from alembic import op

revision = "0076"
down_revision = "0075"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_index("ix_emails_due", table_name="emails")
    op.create_index(
        "ix_emails_due_events",
        "emails",
        ["next_at", "id"],
        postgresql_where=sa.text("status = 'queued' AND kind <> 'campaign'"),
    )
    op.create_index(
        "ix_emails_due_bulk",
        "emails",
        ["next_at", "id"],
        postgresql_where=sa.text("status = 'queued' AND kind = 'campaign'"),
    )


def downgrade() -> None:
    op.drop_index("ix_emails_due_bulk", table_name="emails")
    op.drop_index("ix_emails_due_events", table_name="emails")
    op.create_index("ix_emails_due", "emails", ["next_at"], postgresql_where=sa.text("status = 'queued'"))
