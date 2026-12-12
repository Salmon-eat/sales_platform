"""Jobs: the 60 categories become the client's 150, eight old ones fold into wider ones

The jobs checklist (2026-12-11) has 150 categories. The seed keeps every old category that has a
successor (same id, ads and pages) and moves each profession under its new category by slug. Eight old
categories have no successor of their own; this migration folds each into the wider one that takes its
professions: their professions and any ads move there first, the old addresses lead there (slug
history), and the empty rows go. Saved searches name a category by slug and do not follow the slug
history, so they move to the new slugs here, for the folded categories and for the ones the seed
renames. So do the list pages' counters and index state (seo_pages, keyed by the Spanish slug): a renamed
category's pages keep theirs under the new slug, a folded one's go (its pages redirect).

Every step finds its rows by slug and does nothing where they are missing. Run the taxonomy seed right
after this migration.

Revision ID: 0060
Revises: 0059
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0060"
down_revision: str | None = "0059"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SECTION = "empleo"
# old category (slug es) -> the old category that takes it in (slug es, before the seed renames it)
FOLDED = {
    "arquitectura": "ingenieria",
    "turismo": "hoteleria",
    "banca-finanzas": "contabilidad",
    "seguros": "contabilidad",
    "extranjeria": "derecho",
    "ia-datos": "informatica",
    "ciberseguridad": "informatica",
    "psicologia": "sanidad",
}
# old category (slug es) -> its slug es after the seed (api/seeds/taxonomy.json)
RENAMED = {
    "hoteleria": "turismo-alojamiento",
    "almacen": "compras-almacenes",
    "electricidad": "oficios-instalaciones",
    "alimentacion": "industria-alimentaria",
    "carpinteria": "muebles-madera",
    "mantenimiento": "mantenimiento-industrial",
    "pesca-maritimo": "puertos-maritimo",
    "servicios-sociales": "organizaciones-sociales",
}


def _categories(bind: sa.Connection) -> dict[str, int]:
    """The section's top categories' ids by slug es; empty where the section is missing."""
    rows = bind.execute(
        sa.text("""
            SELECT c.slug->>'es', c.id FROM categories c JOIN sections s ON s.id = c.section_id
            WHERE s.key = :section AND c.parent_id IS NULL
        """),
        {"section": SECTION},
    )
    return {slug: id_ for slug, id_ in rows}


def _move_saved_searches(bind: sa.Connection, old: int, new_slug: str) -> None:
    """Searches saved on the category, in any language, name it by its new slug es."""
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


def _move_seo_pages(bind: sa.Connection, old_slug: str, new_slug: str) -> None:
    """A renamed category's list pages keep their index state and texts under the new slug."""
    bind.execute(
        sa.text("""
            UPDATE seo_pages p
            SET category_key = CAST(:new AS text),
                path_key = concat_ws('|', p.lang, p.section_key, CAST(:new AS text),
                                     coalesce(p.feature, '-'), coalesce(p.location_slug, '-'))
            WHERE p.section_key = :section AND p.category_key = :old
              AND NOT EXISTS (
                  SELECT 1 FROM seo_pages n
                  WHERE n.path_key = concat_ws('|', p.lang, p.section_key, CAST(:new AS text),
                                               coalesce(p.feature, '-'), coalesce(p.location_slug, '-'))
              )
        """),
        {"old": old_slug, "new": new_slug, "section": SECTION},
    )
    _drop_seo_pages(bind, old_slug)


def _drop_seo_pages(bind: sa.Connection, slug: str) -> None:
    """Pages of a category that no longer has its own address leave the counters and the sitemap."""
    bind.execute(
        sa.text("DELETE FROM seo_pages WHERE section_key = :section AND category_key = :slug"),
        {"slug": slug, "section": SECTION},
    )


def _fold(bind: sa.Connection, old: int, target: int, target_slug: str) -> None:
    params = {"old": old, "target": target}
    # its professions wait under the target; the seed then puts each where it belongs
    bind.execute(sa.text("UPDATE categories SET parent_id = :target WHERE parent_id = :old"), params)
    for table in ("listings", "applications", "employer_requests", "synonym_proposals"):
        bind.execute(sa.text(f"UPDATE {table} SET category_id = :target WHERE category_id = :old"), params)
    _move_saved_searches(bind, old, target_slug)
    # a firm's profile lists its categories: the old one becomes the target, once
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
    # an old address of the category opens the target (the resolver follows slug_history)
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


def upgrade() -> None:
    bind = op.get_bind()
    ids = _categories(bind)
    for old_slug, target_slug in FOLDED.items():
        old, target = ids.get(old_slug), ids.get(target_slug)
        if old is not None and target is not None:
            _fold(bind, old, target, RENAMED.get(target_slug, target_slug))
            _drop_seo_pages(bind, old_slug)
    for old_slug, new_slug in RENAMED.items():
        if (old := ids.get(old_slug)) is not None:
            _move_saved_searches(bind, old, new_slug)
            _move_seo_pages(bind, old_slug, new_slug)


def downgrade() -> None:
    # the folded categories are not restored; the old seed brings them back empty
    pass
