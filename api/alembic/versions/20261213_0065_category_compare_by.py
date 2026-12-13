"""Categories: the field their ads are compared by

The master spec 1.2: spare parts are compared within their kind of part (brakes with brakes), not all
parts together. The rule sits on the category so the compare endpoint applies it to every pick, also to
picks a browser kept from before or to an ad whose part kind changed since.

Revision ID: 0065
Revises: 0064
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0065"
down_revision: str | None = "0064"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("categories", sa.Column("compare_by", sa.String(50), nullable=True))


def downgrade() -> None:
    op.drop_column("categories", "compare_by")
