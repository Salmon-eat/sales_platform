"""required attributes per category: which fields an ad in a category must fill

Revision ID: 0040
Revises: 0039
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

revision: str = "0040"
down_revision: str | None = "0039"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "categories",
        sa.Column("required_attributes", ARRAY(sa.String(50)), nullable=False, server_default="{}"),
    )


def downgrade() -> None:
    op.drop_column("categories", "required_attributes")
