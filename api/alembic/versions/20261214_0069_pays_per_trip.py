"""Pay per trip only where the trade is paid that way

The owner's decision of 2026-12-14 on Q5: a salary per trip is offered where the work goes by trips
(the drivers' specialities, taxi and VTC included, and couriers), not in every job, and not to the
dispatchers and managers of the same sectors. categories.pays_per_trip marks each such kind. The seed is
the source; this only spares a running site the wait for the next seed.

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

COURIERS = (
    "repartidor", "repartidor-de-alimentacion", "mensajero", "repartidor-en-moto", "repartidor-en-bicicleta",
)  # fmt: skip


def upgrade() -> None:
    op.add_column(
        "categories", sa.Column("pays_per_trip", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    # the transport sector and its drivers (every conductor-* kind and the old taxista), then the couriers
    op.execute(
        sa.text(
            """
            UPDATE categories c SET pays_per_trip = true
            FROM sections s
            WHERE s.id = c.section_id AND s.key = 'empleo' AND (
                (c.parent_id IS NULL AND c.slug->>'es' = 'transporte')
                OR (c.parent_id = (SELECT id FROM categories WHERE parent_id IS NULL
                                   AND section_id = s.id AND slug->>'es' = 'transporte')
                    AND (c.slug->>'es' LIKE 'conductor%' OR c.slug->>'es' = 'taxista'))
                OR (c.parent_id = (SELECT id FROM categories WHERE parent_id IS NULL
                                   AND section_id = s.id AND slug->>'es' = 'mensajeria-reparto')
                    AND c.slug->>'es' IN :couriers)
            )
            """
        ).bindparams(sa.bindparam("couriers", COURIERS, expanding=True))
    )


def downgrade() -> None:
    op.drop_column("categories", "pays_per_trip")
