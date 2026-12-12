"""Services: the client's 21 categories; translations become a category of their own again

The client's list for Servicios (2026-12-12) has "Traducciones" as one of its 21 categories, so the
translations kind leaves the lawyers' category (where 0059 put it) and becomes a top-level category: the
row moves, keeping its id, ads and saved searches, so the seed updates it instead of making a second one.
The other new categories are created by the seed; the kept ones keep their slugs.

Does nothing where the rows are missing. Run the taxonomy seed right after this migration.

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
    op.get_bind().execute(
        sa.text("""
            UPDATE categories c SET parent_id = NULL
            FROM categories legal, sections s
            WHERE s.id = c.section_id AND s.key = :section
              AND legal.id = c.parent_id AND legal.parent_id IS NULL AND legal.slug->>'es' = :legal
              AND c.slug->>'es' = :kind
              AND NOT EXISTS (
                  SELECT 1 FROM categories top
                  WHERE top.section_id = c.section_id AND top.parent_id IS NULL AND top.slug->>'es' = :kind
              )
        """),
        {"section": SECTION, "legal": LEGAL, "kind": KIND},
    )


def downgrade() -> None:
    # the old seed puts translations back under juridico only together with 0059's step; not repeated here
    pass
