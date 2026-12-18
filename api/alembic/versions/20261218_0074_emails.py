"""Emails: the queue of letters waiting for the worker and the history of every letter sent

Revision ID: 0074
Revises: 0073
Create Date: 2026-12-18
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0074"
down_revision = "0073"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "emails",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("sender", sa.String(10), nullable=False, server_default="noreply"),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("to_email", sa.String(320)),
        sa.Column("lang", sa.String(2), nullable=False),
        sa.Column("subject", sa.String(300)),
        sa.Column("payload", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("ref", sa.String(80), unique=True),
        sa.Column("status", sa.String(10), nullable=False, server_default="queued"),
        sa.Column("attempts", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("error", sa.String(300)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("next_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("status IN ('queued', 'sent', 'failed', 'skipped')", name="status"),
        sa.CheckConstraint("sender IN ('noreply', 'info', 'support')", name="sender"),
    )
    op.create_index("ix_emails_kind", "emails", ["kind"])
    op.create_index("ix_emails_user_id", "emails", ["user_id"])
    op.create_index("ix_emails_to_email", "emails", ["to_email"])
    op.create_index("ix_emails_created_at", "emails", ["created_at"])
    op.create_index("ix_emails_due", "emails", ["next_at"], postgresql_where=sa.text("status = 'queued'"))


def downgrade() -> None:
    op.drop_table("emails")
