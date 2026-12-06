"""an ad's author sees its views and contacts by period: events looked up by ad

Revision ID: 0052
Revises: 0051
Create Date: 2026-12-07
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0052"
down_revision: str | None = "0051"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # most events (page views, searches) have no ad, so they stay out of the index
    op.execute(
        "CREATE INDEX ix_analytics_events_listing_created ON analytics_events (listing_id, created_at)"
        " WHERE listing_id IS NOT NULL"
    )


def downgrade() -> None:
    op.drop_index("ix_analytics_events_listing_created", table_name="analytics_events")
