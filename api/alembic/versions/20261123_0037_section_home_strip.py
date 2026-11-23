"""sections: home_strip, a row of the section's newest ads on the home page

Set in seeds/taxonomy.json (Motor and Inmobiliaria), so turning a strip on or off is data, not code.

Revision ID: 0037
Revises: 0036
Create Date: 2026-11-23
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0037"
down_revision: str | None = "0036"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sections", sa.Column("home_strip", sa.Boolean(), server_default="false", nullable=False))


def downgrade() -> None:
    op.drop_column("sections", "home_strip")
