"""Firms: the directions they want Citobazar for, and a contact person

The master spec 1.2 (6.1): a firm writing its page ticks one or more of the six directions (drivers,
jobs, real estate, Motor, legal, services) and, for each, what it wants to do (post, keep a catalogue,
receive requests, look for candidates, ask for recruitment, promote). The manager reads it, with the
person to talk to, while checking the firm. Older firms have chosen nothing.

Revision ID: 0064
Revises: 0063
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0064"
down_revision: str | None = "0063"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "companies",
        sa.Column("directions", postgresql.JSONB(), server_default="{}", nullable=False),
    )
    op.add_column("companies", sa.Column("contact_name", sa.String(120)))


def downgrade() -> None:
    op.drop_column("companies", "contact_name")
    op.drop_column("companies", "directions")
