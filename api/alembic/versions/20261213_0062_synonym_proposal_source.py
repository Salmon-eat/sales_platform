"""Search word proposals: where a word came from, and which batch brought it

Until now every proposal came from visitors' searches. Batches of slang written offline (seeds/
search_synonym_proposals/) land in the same review queue, so a row now says where it came from: the
nightly job must never overwrite or apply an offline word by itself, and the admin reviews a batch as a
whole.

Revision ID: 0062
Revises: 0061
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0062"
down_revision: str | None = "0061"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "synonym_proposals",
        sa.Column("source", sa.String(12), server_default="search", nullable=False),
    )
    op.add_column("synonym_proposals", sa.Column("batch", sa.String(40)))
    op.create_check_constraint(
        "ck_synonym_proposals_source", "synonym_proposals", "source IN ('search', 'offline')"
    )
    op.create_index("ix_synonym_proposals_source", "synonym_proposals", ["source", "status"])


def downgrade() -> None:
    op.drop_index("ix_synonym_proposals_source", table_name="synonym_proposals")
    op.drop_constraint("ck_synonym_proposals_source", "synonym_proposals", type_="check")
    op.drop_column("synonym_proposals", "batch")
    op.drop_column("synonym_proposals", "source")
