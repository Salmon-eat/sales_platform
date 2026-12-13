"""Categories: the section-wide fields an ad there carries

Motor's fields of the whole section (mileage, fuel, DGT label, upholstery…) were offered for every kind,
spare parts and machines included. The master spec 1.2 (2026-12-13) asks for no car fields there, so a
category may now list the section fields it takes; none listed keeps all of them, as before. The seed
then takes those fields' values out of that kind's ads, as it does for any field taken out.

Revision ID: 0063
Revises: 0062
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0063"
down_revision: str | None = "0062"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("categories", sa.Column("section_fields", postgresql.ARRAY(sa.String(50))))


def downgrade() -> None:
    op.drop_column("categories", "section_fields")
