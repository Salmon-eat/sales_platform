"""page texts edited in the admin are kept: seed-content no longer overwrites them

Revision ID: 0054
Revises: 0053
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0054"
down_revision: str | None = "0053"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("content_blocks", sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "content_blocks",
        sa.Column(
            "edited_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
    )


def downgrade() -> None:
    op.drop_column("content_blocks", "edited_by_id")
    op.drop_column("content_blocks", "edited_at")
