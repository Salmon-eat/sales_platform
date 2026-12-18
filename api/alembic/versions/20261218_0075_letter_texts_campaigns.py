"""Letter texts edited by the team, and newsletter campaigns

Revision ID: 0075
Revises: 0074
Create Date: 2026-12-18
"""

import sqlalchemy as sa
from alembic import op

revision = "0075"
down_revision = "0074"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "letter_texts",
        sa.Column("kind", sa.String(30), primary_key=True),
        sa.Column("lang", sa.String(2), primary_key=True),
        sa.Column("subject", sa.String(300)),
        sa.Column("title", sa.String(300)),
        sa.Column("intro", sa.Text()),
        sa.Column("button", sa.String(100)),
        sa.Column("note", sa.Text()),
        sa.Column("updated_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "campaigns",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lang", sa.String(2), nullable=False),
        sa.Column("subject", sa.String(300), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("button_label", sa.String(100)),
        sa.Column("button_url", sa.String(500)),
        sa.Column("status", sa.String(10), nullable=False, server_default="draft"),
        sa.Column("recipients", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("status IN ('draft', 'sent')", name="status"),
    )


def downgrade() -> None:
    op.drop_table("campaigns")
    op.drop_table("letter_texts")
