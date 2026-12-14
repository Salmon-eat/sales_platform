"""A vacancy may ask for a CV; by default a candidate applies without one

The owner's decision of 2026-12-14 (spec §13, Q6): applying to a job never needs a CV unless the
employer asks for it. The flag sits on the listing; job searches can show only vacancies that take
an application without a CV.

Revision ID: 0068
Revises: 0067
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0068"
down_revision: str | None = "0067"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "listings", sa.Column("cv_required", sa.Boolean(), nullable=False, server_default=sa.false())
    )


def downgrade() -> None:
    op.drop_column("listings", "cv_required")
