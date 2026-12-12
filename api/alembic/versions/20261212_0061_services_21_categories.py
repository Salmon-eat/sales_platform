"""Services: the client's 21 categories; translations become a category of their own again

The client's list for Servicios (2026-12-12) has "Traducciones" as one of its 21 categories, so the
translations kind leaves the lawyers' category (where 0059 put it) and becomes a top-level category: the
row moves, keeping its id, ads and saved searches, so the seed updates it instead of making a second one.
The other new categories are created by the seed; the kept ones keep their slugs. On the live site the
translations never stood under juridico (0059 and this one ship together), so no old address needs a
redirect.

Does nothing where the rows are missing. Run the taxonomy seed right after this migration: without it the
15 new categories do not exist.

Revision ID: 0061
Revises: 0060
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0061"
down_revision: str | None = "0060"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SECTION = "servicios-sec"
LEGAL = "juridico"
KIND = "traducciones"


def upgrade() -> None:
    # only while no top-level category of that slug exists yet (a rerun, or a seed that ran first)
    _execute(
        """
            UPDATE categories c SET parent_id = NULL
            FROM categories legal, sections s
            WHERE s.id = c.section_id AND s.key = :section
              AND legal.id = c.parent_id AND legal.parent_id IS NULL AND legal.slug->>'es' = :legal
              AND c.slug->>'es' = :kind
              AND NOT EXISTS (
                  SELECT 1 FROM categories top
                  WHERE top.section_id = c.section_id AND top.parent_id IS NULL AND top.slug->>'es' = :kind
              )
        """
    )


def downgrade() -> None:
    # back under juridico, the same row with its ads, as 0059 left it; the older seed then finds the kind
    _execute("""
        UPDATE categories c SET parent_id = legal.id
        FROM categories legal, sections s
        WHERE s.id = c.section_id AND s.key = :section
          AND legal.section_id = c.section_id AND legal.parent_id IS NULL AND legal.slug->>'es' = :legal
          AND c.parent_id IS NULL AND c.slug->>'es' = :kind
          AND NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = legal.id AND k.slug->>'es' = :kind)
    """)


def _execute(sql: str) -> None:
    op.get_bind().execute(sa.text(sql), {"section": SECTION, "legal": LEGAL, "kind": KIND})
