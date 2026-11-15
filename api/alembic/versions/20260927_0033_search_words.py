"""search vocabulary: the words used in live ads, so a misspelled query word can be corrected

Postgres has stemmers for Spanish and English but not for Ukrainian or Russian. Instead of adding a
dictionary per language, we collect our own vocabulary: every word that appears in a live ad, in any
of the four languages, with the number of ads that contain it.

A query word that is not in that list is matched against it by trigrams, so "дивани" (sofas), "diwan"
and "диван" (sofa) all resolve to the word the ads use. A word is only corrected to one that appears in
some ad, so a correction always returns results.

Revision ID: 0033
Revises: 0032
Create Date: 2026-09-27
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0033"
down_revision: str | None = "0032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "search_words",
        sa.Column("word", sa.String(60), primary_key=True),
        # in how many ads it appears: a word from one ad is a weaker suggestion than a common one
        sa.Column("hits", sa.Integer(), server_default="1", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.execute("CREATE INDEX ix_search_words_trgm ON search_words USING gin (word gin_trgm_ops)")


def downgrade() -> None:
    op.drop_table("search_words")
