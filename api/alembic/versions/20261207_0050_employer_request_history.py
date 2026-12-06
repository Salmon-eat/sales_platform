"""the history of an employer's request: who changed what and when, never edited afterwards

Revision ID: 0050
Revises: 0049
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0050"
down_revision: str | None = "0049"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "employer_request_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "request_id",
            sa.Integer(),
            sa.ForeignKey("employer_requests.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("field", sa.String(20), nullable=False),
        sa.Column("old_value", sa.String(40)),
        sa.Column("new_value", sa.String(40)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "field IN ('status', 'assignee', 'next_action_on', 'staff_note')",
            name="ck_employer_request_events_field",
        ),
    )
    op.create_index("ix_employer_request_events_request_id", "employer_request_events", ["request_id"])
    # the history is a record: rows are added, never changed. The one change allowed is the author
    # becoming empty when their account is deleted (the foreign key's ON DELETE SET NULL).
    op.execute(
        """
        CREATE FUNCTION employer_request_events_frozen() RETURNS trigger AS $$
        BEGIN
            IF NEW.actor_id IS NULL
               AND OLD.actor_id IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.actor_id)
               AND (NEW.id, NEW.request_id, NEW.field, NEW.old_value, NEW.new_value, NEW.created_at)
                   IS NOT DISTINCT FROM
                   (OLD.id, OLD.request_id, OLD.field, OLD.old_value, OLD.new_value, OLD.created_at)
            THEN
                RETURN NEW;
            END IF;
            RAISE EXCEPTION 'employer request history is append-only';
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        "CREATE TRIGGER employer_request_events_no_update BEFORE UPDATE ON employer_request_events"
        " FOR EACH ROW EXECUTE FUNCTION employer_request_events_frozen()"
    )


def downgrade() -> None:
    op.drop_table("employer_request_events")
    op.execute("DROP FUNCTION employer_request_events_frozen()")
