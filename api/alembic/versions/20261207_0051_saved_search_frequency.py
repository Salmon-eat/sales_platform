"""a saved search tells its owner as soon as there is something new, once a day or once a week

Revision ID: 0051
Revises: 0050
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0051"
down_revision: str | None = "0050"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # every existing search keeps today's behaviour: a letter as soon as the hourly job finds something
    op.add_column(
        "saved_searches",
        sa.Column("frequency", sa.String(10), server_default="instant", nullable=False),
    )
    op.execute(
        "ALTER TABLE saved_searches ADD CONSTRAINT ck_saved_searches_frequency"
        " CHECK (frequency IN ('instant', 'daily', 'weekly'))"
    )
    op.add_column("saved_searches", sa.Column("retry_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("saved_searches", "retry_at")
    op.drop_column("saved_searches", "frequency")
