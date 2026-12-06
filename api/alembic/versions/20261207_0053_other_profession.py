"""an ad in "Other" names its own trade; the team sees the names to grow the catalogue

Revision ID: 0053
Revises: 0052
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0053"
down_revision: str | None = "0052"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # set by the taxonomy seed (seed-taxonomy) on the categories that ask for it
    op.add_column(
        "categories", sa.Column("asks_name", sa.Boolean(), server_default="false", nullable=False)
    )
    op.add_column("listings", sa.Column("other_profession", sa.String(80), nullable=True))
    # the seed is the source (asks_name on "otros"); this only spares a running site the wait for
    # the next seed-taxonomy, so the field shows from the first start after the update
    op.execute(
        "UPDATE categories SET asks_name = true"
        " WHERE slug->>'es' = 'otros'"
        " AND section_id = (SELECT id FROM sections WHERE key = 'empleo')"
    )


def downgrade() -> None:
    op.drop_column("listings", "other_profession")
    op.drop_column("categories", "asks_name")
