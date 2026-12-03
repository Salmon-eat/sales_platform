"""real estate rooms: the last option "4+" becomes "4" now that "5+" exists next to it

Revision ID: 0043
Revises: 0042
Create Date: 2026-12-03
"""
from collections.abc import Sequence

from alembic import op

revision: str = "0043"
down_revision: str | None = "0042"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _remap(old: str, new: str) -> None:
    op.execute(
        f"UPDATE listings SET attributes = jsonb_set(attributes, '{{rooms}}', '\"{new}\"') "
        f"WHERE attributes->>'rooms' = '{old}'"
    )


def upgrade() -> None:
    _remap("4+", "4")


def downgrade() -> None:
    _remap("4", "4+")
