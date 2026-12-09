"""categories.open_for_posts: a retired kind takes no new ads but keeps its old ones

The drivers' page moves to the client's 36 specialities; the kinds left over keep their ads and pages
until each is checked and moved by hand.

Revision ID: 0056
Revises: 0055
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0056"
down_revision: str | None = "0055"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "categories", sa.Column("open_for_posts", sa.Boolean(), nullable=False, server_default="true")
    )


def downgrade() -> None:
    op.drop_column("categories", "open_for_posts")
