"""Viewing and quote requests to an ad's author

The owner's decision of 2026-12-14 (spec §13, item 4): a visitor proposes a viewing time (real estate,
motor) or asks for a quote (services) of that ad's author only; an agency ad without an author account
goes to the managers by hand.

- sections.request_kind (viewing | quote) and categories.request_kind_override (viewing | quote | none):
  which request a section's ads take, as data; the seed is the source, set here so a running site need
  not wait for it.
- contact_requests: the request, tied to a chat (direct) or to an application (managers);
  contact_request_photos: up to three private photos of the work to quote.
- conversation_messages.type / request_id / request_event: each step of a request is a chat message.
- applications.kind: application | viewing | quote, so the team can filter its queue.

Revision ID: 0070
Revises: 0069
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0070"
down_revision: str | None = "0069"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sections", sa.Column("request_kind", sa.String(10)))
    op.create_check_constraint(
        op.f("ck_sections_request_kind"), "sections", "request_kind IN ('viewing', 'quote')"
    )
    op.add_column("categories", sa.Column("request_kind_override", sa.String(10)))
    op.create_check_constraint(
        op.f("ck_categories_request_kind_override"),
        "categories",
        "request_kind_override IN ('viewing', 'quote', 'none')",
    )
    op.execute("UPDATE sections SET request_kind = 'viewing' WHERE key IN ('inmobiliaria', 'motor')")
    op.execute("UPDATE sections SET request_kind = 'quote' WHERE key = 'servicios-sec'")
    op.execute(
        "UPDATE categories SET request_kind_override = 'none' WHERE parent_id IS NULL "
        "AND slug->>'es' = 'recambios' AND section_id = (SELECT id FROM sections WHERE key = 'motor')"
    )

    op.add_column(
        "applications", sa.Column("kind", sa.String(12), nullable=False, server_default="application")
    )
    op.create_check_constraint(
        op.f("ck_applications_kind"), "applications", "kind IN ('application', 'viewing', 'quote')"
    )

    op.create_table(
        "contact_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column(
            "conversation_id", sa.Integer(), sa.ForeignKey("conversations.id", ondelete="CASCADE"), index=True
        ),
        sa.Column(
            "application_id", sa.Integer(), sa.ForeignKey("applications.id", ondelete="CASCADE"), unique=True
        ),
        sa.Column("status", sa.String(12)),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("proposed_at", sa.DateTime(timezone=True)),
        sa.Column("description", sa.Text()),
        sa.Column("location", sa.String(200)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("kind IN ('viewing', 'quote')", name=op.f("ck_contact_requests_kind")),
        sa.CheckConstraint(
            "status IN ('proposed', 'countered', 'confirmed', 'submitted', 'answered', 'declined', "
            "'withdrawn', 'expired')",
            name=op.f("ck_contact_requests_status"),
        ),
        sa.CheckConstraint(
            "(conversation_id IS NULL) <> (application_id IS NULL)",
            name=op.f("ck_contact_requests_one_target"),
        ),
        # a direct request always has a state; a manager's request follows its application
        sa.CheckConstraint(
            "(conversation_id IS NULL) = (status IS NULL)", name=op.f("ck_contact_requests_status_direct")
        ),
    )
    op.create_index(
        "uq_contact_requests_open",
        "contact_requests",
        ["conversation_id", "kind"],
        unique=True,
        postgresql_where=sa.text("status IN ('proposed', 'countered', 'submitted')"),
    )
    op.create_table(
        "contact_request_photos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "request_id",
            sa.Integer(),
            sa.ForeignKey("contact_requests.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.add_column(
        "conversation_messages", sa.Column("type", sa.String(20), nullable=False, server_default="text")
    )
    op.create_check_constraint(
        op.f("ck_conversation_messages_type"), "conversation_messages", "type IN ('text', 'request_event')"
    )
    op.add_column(
        "conversation_messages",
        sa.Column("request_id", sa.Integer(), sa.ForeignKey("contact_requests.id", ondelete="CASCADE")),
    )
    op.add_column("conversation_messages", sa.Column("request_event", postgresql.JSONB()))


def downgrade() -> None:
    op.drop_column("conversation_messages", "request_event")
    op.drop_column("conversation_messages", "request_id")
    op.drop_constraint(op.f("ck_conversation_messages_type"), "conversation_messages")
    op.drop_column("conversation_messages", "type")
    op.drop_table("contact_request_photos")
    op.drop_index("uq_contact_requests_open", table_name="contact_requests")
    op.drop_table("contact_requests")
    op.drop_constraint(op.f("ck_applications_kind"), "applications")
    op.drop_column("applications", "kind")
    op.drop_constraint(op.f("ck_categories_request_kind_override"), "categories")
    op.drop_column("categories", "request_kind_override")
    op.drop_constraint(op.f("ck_sections_request_kind"), "sections")
    op.drop_column("sections", "request_kind")
