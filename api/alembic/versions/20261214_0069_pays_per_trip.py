"""Pay per trip only where the trade is paid that way

The owner's decision of 2026-12-14 on Q5: a salary per trip is offered where the work goes by trips
(transport and its drivers' specialities, couriers and delivery, taxi and VTC), not in every job.
categories.pays_per_trip marks the sector; its kinds take it from there. The seed is the source; this
only spares a running site the wait for the next seed.

Revision ID: 0069
Revises: 0068
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0069"
down_revision: str | None = "0068"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TRIP_SECTORS = ("transporte", "mensajeria-reparto")


def upgrade() -> None:
    op.add_column(
        "categories", sa.Column("pays_per_trip", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.execute(
        sa.text(
            "UPDATE categories SET pays_per_trip = true WHERE parent_id IS NULL AND slug->>'es' IN :slugs "
            "AND section_id = (SELECT id FROM sections WHERE key = 'empleo')"
        ).bindparams(sa.bindparam("slugs", TRIP_SECTORS, expanding=True))
    )


def downgrade() -> None:
    op.drop_column("categories", "pays_per_trip")
