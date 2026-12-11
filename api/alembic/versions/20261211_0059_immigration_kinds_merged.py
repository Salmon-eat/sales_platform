"""Lawyers and paperwork: three immigration kinds become one, translations move in

The client's list for "Abogados y gestoría" has one "Extranjería" kind with a procedure filter where we had
three kinds: residence and NIE, work permit, citizenship. The seed renames the residence kind to
Extranjería; this migration moves the other two kinds' ads into it first, each ad keeping what it was about
as its procedure, sends the old addresses there (slug history) and removes the two empty kinds. Saved
searches follow, with the procedure as a filter.

The top-level "Traducciones" becomes one of the nine kinds: the row moves under juridico, keeping its id,
so the seed updates it instead of making a second one.

Every step finds its rows by slug and does nothing where they are missing. Run the taxonomy seed right
after this migration.

Revision ID: 0059
Revises: 0058
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0059"
down_revision: str | None = "0058"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SECTION = "servicios-sec"
LEGAL = "juridico"
TARGET = "residencia-nie"  # renamed by the seed to IMMIGRATION
IMMIGRATION = "extranjeria"
# old kind (slug es) -> procedure_type of its ads (api/seeds/taxonomy.json, field set "immigration")
PROCEDURES = {
    "residencia-nie": "residence",
    "permiso-de-trabajo": "work_permit",
    "nacionalidad": "nationality",
}
# kinds renamed by the seed: saved searches name the category by slug and would lose it
RENAMED = {"asesoria-autonomos": "autonomos-empresas"}


def _kinds(bind: sa.Connection) -> tuple[int | None, dict[str, int]]:
    """juridico's id and its kinds' ids by slug es; (None, {}) where the section has no juridico."""
    legal = bind.scalar(
        sa.text("""
            SELECT c.id FROM categories c JOIN sections s ON s.id = c.section_id
            WHERE s.key = :section AND c.parent_id IS NULL AND c.slug->>'es' = :legal
        """),
        {"section": SECTION, "legal": LEGAL},
    )
    if legal is None:
        return None, {}
    rows = bind.execute(
        sa.text("SELECT slug->>'es', id FROM categories WHERE parent_id = :legal"), {"legal": legal}
    )
    return legal, {slug: id_ for slug, id_ in rows}


def _merge_immigration(bind: sa.Connection, kinds: dict[str, int]) -> None:
    target = kinds.get(TARGET)
    if target is None:
        return
    for slug, procedure in PROCEDURES.items():
        old = kinds.get(slug)
        if old is None:
            continue
        params = {"old": old, "target": target, "procedure": procedure}
        bind.execute(
            sa.text("""
                UPDATE listings
                SET category_id = :target,
                    -- an ad that already says its procedure keeps it
                    attributes = jsonb_build_object(
                        'procedure_type', jsonb_build_array(CAST(:procedure AS text))
                    ) || attributes
                WHERE category_id = :old
            """),
            params,
        )
        bind.execute(
            sa.text("""
                UPDATE saved_searches
                SET category_slug = :immigration,
                    params = params || jsonb_build_object('a.procedure_type', CAST(:procedure AS text))
                WHERE section_key = :section AND category_slug IN (
                    SELECT jsonb_array_elements_text(jsonb_path_query_array(slug, '$.*'))
                    FROM categories WHERE id = :old
                )
            """),
            {**params, "immigration": IMMIGRATION, "section": SECTION},
        )
        if old == target:
            continue
        # whatever else points at the old kind goes with its ads
        for table in ("applications", "employer_requests", "synonym_proposals"):
            moved = f"UPDATE {table} SET category_id = :target WHERE category_id = :old"
            bind.execute(sa.text(moved), params)
        # a firm's profile lists its kinds: the old one becomes Extranjería, once
        bind.execute(
            sa.text("""
                UPDATE companies
                SET category_ids = ARRAY(
                    SELECT DISTINCT unnest(
                        array_replace(category_ids, CAST(:old AS integer), CAST(:target AS integer))
                    )
                )
                WHERE CAST(:old AS integer) = ANY(category_ids)
            """),
            params,
        )
        # an old address of the kind opens Extranjería (the resolver follows slug_history)
        bind.execute(
            sa.text("""
                INSERT INTO slug_history (entity_type, entity_id, lang, old_slug)
                SELECT 'category', :target, s.key, s.value FROM categories c, jsonb_each_text(c.slug) s
                WHERE c.id = :old
                ON CONFLICT (entity_type, lang, old_slug) DO UPDATE SET entity_id = EXCLUDED.entity_id
            """),
            params,
        )
        # and so do the addresses it had before
        bind.execute(
            sa.text("""
                UPDATE slug_history SET entity_id = :target
                WHERE entity_type = 'category' AND entity_id = :old
            """),
            params,
        )
        bind.execute(sa.text("DELETE FROM categories WHERE id = :old"), params)


def _rename_saved_searches(bind: sa.Connection, kinds: dict[str, int]) -> None:
    for old_slug, new_slug in RENAMED.items():
        old = kinds.get(old_slug)
        if old is None:
            continue
        bind.execute(
            sa.text("""
                UPDATE saved_searches SET category_slug = :new
                WHERE section_key = :section AND category_slug IN (
                    SELECT jsonb_array_elements_text(jsonb_path_query_array(slug, '$.*'))
                    FROM categories WHERE id = :old
                )
            """),
            {"new": new_slug, "old": old, "section": SECTION},
        )


def _move_translations(bind: sa.Connection, legal: int, kinds: dict[str, int]) -> None:
    if "traducciones" in kinds:
        return
    bind.execute(
        sa.text("""
            UPDATE categories c SET parent_id = :legal
            FROM sections s
            WHERE s.id = c.section_id AND s.key = :section AND c.parent_id IS NULL
              AND c.slug->>'es' = 'traducciones'
              AND NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = c.id)
        """),
        {"legal": legal, "section": SECTION},
    )


def upgrade() -> None:
    bind = op.get_bind()
    legal, kinds = _kinds(bind)
    if legal is None:
        return
    _merge_immigration(bind, kinds)
    _rename_saved_searches(bind, kinds)
    _move_translations(bind, legal, kinds)


def downgrade() -> None:
    # the merged kinds and their ads' old split are not restored; the old seed brings the kinds back empty
    pass
