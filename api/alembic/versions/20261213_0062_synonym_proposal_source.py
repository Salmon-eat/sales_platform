"""Search word proposals: where a word came from, and which batch brought it

Until now every proposal came from visitors' searches. Batches of slang written offline (seeds/
search_synonym_proposals/) land in the same review queue, so a row now says where it came from: the
nightly job must never overwrite or apply an offline word by itself, and the admin reviews a batch as a
whole.

Offline words keep their natural spelling ("chófer") while the nightly job sees the folded form visitors
type ("chofer"). Both must find the same row, so rows are now unique by the folded key, not by the
spelling. Rows written so far all came from searches and are already folded: their key is their word.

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
    op.add_column("synonym_proposals", sa.Column("key", sa.String(60)))
    op.execute("UPDATE synonym_proposals SET key = word")
    op.alter_column("synonym_proposals", "key", nullable=False)
    op.drop_constraint("uq_synonym_proposals_word_lang", "synonym_proposals", type_="unique")
    op.create_unique_constraint("uq_synonym_proposals_key_lang", "synonym_proposals", ["key", "lang"])
    op.create_check_constraint(
        "ck_synonym_proposals_source", "synonym_proposals", "source IN ('search', 'offline')"
    )
    op.create_index("ix_synonym_proposals_source", "synonym_proposals", ["source", "status"])


def downgrade() -> None:
    op.drop_index("ix_synonym_proposals_source", table_name="synonym_proposals")
    op.drop_constraint("ck_synonym_proposals_source", "synonym_proposals", type_="check")
    op.drop_constraint("uq_synonym_proposals_key_lang", "synonym_proposals", type_="unique")
    # two spellings of one word may share a key; the old rule keeps one row per spelling
    op.create_unique_constraint("uq_synonym_proposals_word_lang", "synonym_proposals", ["word", "lang"])
    op.drop_column("synonym_proposals", "key")
    op.drop_column("synonym_proposals", "batch")
    op.drop_column("synonym_proposals", "source")
