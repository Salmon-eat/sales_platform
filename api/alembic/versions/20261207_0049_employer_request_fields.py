"""an employer's request for staff gets structured fields: profession, headcount, province, salary,
contract, start date, requirements

Revision ID: 0049
Revises: 0048
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0049"
down_revision: str | None = "0048"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "employer_requests"


def upgrade() -> None:
    # all nullable: requests sent before this change only have the free text
    op.add_column(
        TABLE,
        sa.Column("category_id", sa.Integer(), sa.ForeignKey("categories.id", ondelete="SET NULL")),
    )
    op.add_column(TABLE, sa.Column("headcount", sa.SmallInteger()))
    op.add_column(
        TABLE,
        sa.Column("province_id", sa.Integer(), sa.ForeignKey("locations.id", ondelete="SET NULL")),
    )
    op.add_column(TABLE, sa.Column("salary_amount", sa.Integer()))
    op.add_column(TABLE, sa.Column("salary_period", sa.String(10)))
    op.add_column(TABLE, sa.Column("contract", sa.String(20)))
    op.add_column(TABLE, sa.Column("start_on", sa.Date()))
    op.add_column(TABLE, sa.Column("requirements", sa.Text(), server_default="", nullable=False))
    op.create_index("ix_employer_requests_category_id", TABLE, ["category_id"])
    op.execute(
        f"ALTER TABLE {TABLE} ADD CONSTRAINT ck_employer_requests_headcount_range"
        " CHECK (headcount BETWEEN 1 AND 500)"
    )


def downgrade() -> None:
    op.execute(f"ALTER TABLE {TABLE} DROP CONSTRAINT ck_employer_requests_headcount_range")
    op.drop_index("ix_employer_requests_category_id", TABLE)
    for column in (
        "requirements", "start_on", "contract", "salary_period", "salary_amount",
        "province_id", "headcount", "category_id",
    ):
        op.drop_column(TABLE, column)
