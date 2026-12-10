"""attribute_definitions.match_all: a list filter where every chosen value must match

Motor equipment ("Equipamiento") is searched as "has all of these extras", not "has any of them";
the other list filters keep matching any chosen value.

Revision ID: 0057
Revises: 0056
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0057"
down_revision: str | None = "0056"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "attribute_definitions",
        sa.Column("match_all", sa.Boolean(), nullable=False, server_default="false"),
    )


def downgrade() -> None:
    op.drop_column("attribute_definitions", "match_all")
