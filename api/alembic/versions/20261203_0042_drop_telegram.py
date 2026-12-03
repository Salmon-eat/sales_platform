"""drop Telegram: sign-in, notifications, the order bot sync and Telegram as a contact or messenger

- users: telegram_id, telegram_username, notify_telegram
- companies: telegram; listings.contact loses its "telegram" key
- applications from the bot are deleted, with their messages and the bot_outgoing queue;
  applications.bot_app_id / bot and application_messages.bot_message_id / delivery / content_type go
- messenger 'telegram' becomes 'phone' (applications, employer requests); tracked links on the
  'telegram' channel become 'other'
- CHECK constraints no longer list 'telegram', 'bot' or the bot's 'note' author

Revision ID: 0042
Revises: 0041
Create Date: 2026-12-03
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0042"
down_revision: str | None = "0041"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# the name the naming convention gave it in 0016
AUTHOR_CHECK = "ck_application_messages_ck_application_messages_author"


def _check(table: str, name: str, condition: str) -> None:
    op.execute(f"ALTER TABLE {table} DROP CONSTRAINT {name}")
    op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({condition})")


def upgrade() -> None:
    op.drop_index("ix_users_telegram_id", table_name="users")
    for column in ("telegram_id", "telegram_username", "notify_telegram"):
        op.drop_column("users", column)
    op.drop_column("companies", "telegram")
    op.execute("UPDATE listings SET contact = contact - 'telegram' WHERE contact ? 'telegram'")

    op.drop_table("bot_outgoing")
    op.execute("DELETE FROM applications WHERE source = 'bot'")
    op.execute("DELETE FROM application_messages WHERE author = 'note'")
    op.drop_index("ix_application_messages_bot_message_id", table_name="application_messages")
    for column in ("bot_message_id", "delivery", "content_type"):
        op.drop_column("application_messages", column)
    op.drop_index("ix_applications_bot_app_id", table_name="applications")
    op.drop_column("applications", "bot")
    op.drop_column("applications", "bot_app_id")

    op.execute("UPDATE applications SET messenger = 'phone' WHERE messenger = 'telegram'")
    op.execute("UPDATE employer_requests SET messenger = 'phone' WHERE messenger = 'telegram'")
    op.execute("UPDATE tracked_links SET channel = 'other' WHERE channel = 'telegram'")

    _check("applications", "ck_applications_messenger", "messenger IN ('phone', 'whatsapp', 'viber')")
    _check("applications", "ck_applications_source", "source IN ('site', 'chat')")
    _check("application_messages", AUTHOR_CHECK, "author IN ('visitor', 'staff')")


def downgrade() -> None:
    _check("application_messages", AUTHOR_CHECK, "author IN ('visitor', 'staff', 'note')")
    _check("applications", "ck_applications_source", "source IN ('site', 'bot', 'chat')")
    _check(
        "applications",
        "ck_applications_messenger",
        "messenger IN ('phone', 'telegram', 'whatsapp', 'viber')",
    )

    op.add_column("applications", sa.Column("bot_app_id", sa.Integer()))
    op.add_column("applications", sa.Column("bot", JSONB(), server_default="{}", nullable=False))
    op.create_index("ix_applications_bot_app_id", "applications", ["bot_app_id"], unique=True)
    op.add_column("application_messages", sa.Column("bot_message_id", sa.Integer()))
    op.add_column("application_messages", sa.Column("delivery", sa.String(10)))
    op.add_column("application_messages", sa.Column("content_type", sa.String(20)))
    op.create_index(
        "ix_application_messages_bot_message_id", "application_messages", ["bot_message_id"], unique=True
    )
    op.create_table(
        "bot_outgoing",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "application_id",
            sa.Integer(),
            sa.ForeignKey(
                "applications.id", ondelete="CASCADE", name="fk_bot_outgoing_application_id_applications"
            ),
            nullable=False,
        ),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column(
            "message_id",
            sa.Integer(),
            sa.ForeignKey(
                "application_messages.id",
                ondelete="CASCADE",
                name="fk_bot_outgoing_message_id_application_messages",
            ),
        ),
        sa.Column("status", sa.String(20)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('message', 'status')", name="ck_bot_outgoing_kind"),
    )

    op.add_column("companies", sa.Column("telegram", sa.String(64)))
    op.add_column(
        "users", sa.Column("notify_telegram", sa.Boolean(), server_default="true", nullable=False)
    )
    op.add_column("users", sa.Column("telegram_username", sa.String(64)))
    op.add_column("users", sa.Column("telegram_id", sa.BigInteger()))
    op.create_index("ix_users_telegram_id", "users", ["telegram_id"], unique=True)
