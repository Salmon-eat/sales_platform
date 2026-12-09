"""listings.point_source: only a pin the author published counts as the ad's place

Rows that exist get "unknown": a point copied from the town and an own point look the same, and guessing
would publish somebody's address. The "near me" search and the map skip them.

Revision ID: 0055
Revises: 0054
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0055"
down_revision: str | None = "0054"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "listings", sa.Column("point_source", sa.String(10), nullable=False, server_default="unknown")
    )
    op.create_check_constraint(
        "ck_listings_point_source", "listings", "point_source IN ('pin', 'town', 'unknown')"
    )


def downgrade() -> None:
    op.drop_constraint("ck_listings_point_source", "listings", type_="check")
    op.drop_column("listings", "point_source")
