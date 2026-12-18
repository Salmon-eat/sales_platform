"""Newsletter consent: the person's state and an append-only log of how they got there

Revision ID: 0073
Revises: 0072
Create Date: 2026-12-18
"""

import sqlalchemy as sa
from alembic import op

revision = "0073"
down_revision = "0072"
branch_labels = None
depends_on = None

STATES = "('off', 'asked', 'on')"


def upgrade() -> None:
    op.add_column("users", sa.Column("marketing", sa.String(10), nullable=False, server_default="off"))
    op.add_column("users", sa.Column("marketing_at", sa.DateTime(timezone=True)))
    op.create_check_constraint("marketing", "users", f"marketing IN {STATES}")
    op.create_table(
        "marketing_consents",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("event", sa.String(10), nullable=False),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("email", sa.String(320)),
        sa.Column("text_version", sa.String(20), nullable=False),
        sa.Column("lang", sa.String(2), nullable=False),
        sa.Column("ip", sa.String(45)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("event IN ('asked', 'confirmed', 'withdrawn')", name="event"),
        sa.CheckConstraint(
            "source IN ('account', 'sign_in', 'email_link', 'account_deleted')", name="source"
        ),
    )
    op.create_index("ix_marketing_consents_user_id", "marketing_consents", ["user_id"])
    # proof is only proof if nobody can edit or remove it afterwards; clearing old rows under a retention
    # policy will be a migration of its own that lifts this on purpose
    op.execute(
        """
        CREATE FUNCTION marketing_consents_frozen() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'the newsletter consent log is append-only';
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        "CREATE TRIGGER marketing_consents_no_change BEFORE UPDATE OR DELETE ON marketing_consents"
        " FOR EACH ROW EXECUTE FUNCTION marketing_consents_frozen()"
    )


def downgrade() -> None:
    op.drop_table("marketing_consents")
    op.execute("DROP FUNCTION marketing_consents_frozen()")
    op.drop_constraint("marketing", "users", type_="check")
    op.drop_column("users", "marketing_at")
    op.drop_column("users", "marketing")
