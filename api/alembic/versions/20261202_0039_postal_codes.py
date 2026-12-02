"""postal codes: a five-digit code leads to its municipality (search by postal code)

Revision ID: 0039
Revises: 0038
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0039"
down_revision: str | None = "0038"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "postal_codes",
        sa.Column("code", sa.String(5), primary_key=True),
        sa.Column(
            "location_id",
            sa.Integer(),
            sa.ForeignKey("locations.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.CheckConstraint("code ~ '^[0-9]{5}$'", name="ck_postal_codes_code"),
    )
    op.create_index("ix_postal_codes_location_id", "postal_codes", ["location_id"])


def downgrade() -> None:
    op.drop_index("ix_postal_codes_location_id", table_name="postal_codes")
    op.drop_table("postal_codes")
