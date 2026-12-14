"""Text characteristics: a spare part's compatible model, years and OEM number

The owner's decision of 2026-12-14: until a licensed make/model catalogue exists, a part's model, years
and OEM reference are typed by hand into optional fields of their own, not only into the description,
so they can be searched and compared. Such a field is a "text" attribute:

- the attribute types accept "text";
- the search document takes the ad's text values as language-neutral words (an OEM number or "Golf"
  is the same in every language), so typing one finds the ad;
- the document is rebuilt when an ad's characteristics change, not only its category or place.

Revision ID: 0066
Revises: 0065
Create Date: 2026-12-14
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op

revision: str = "0066"
down_revision: str | None = "0065"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_TYPES = ("bool", "enum", "multi_enum", "int_range", "int")
# a text field of this ad (l, its category c): a key is unique only within its category or section, so
# another kind's field of the same name, of another type, is not taken for one
APPLIES = (
    "d.type = 'text' AND (d.category_id IN (c.id, c.parent_id) OR d.section_id = l.section_id)"
)
NEW_TYPES = (*OLD_TYPES, "text")


def _languages_migration():  # type: ignore[no-untyped-def]
    """The search function as migration 0038 last wrote it: this one adds to it, never forks it."""
    path = Path(__file__).with_name("20261124_0038_more_languages.py")
    spec = importlib.util.spec_from_file_location("migration_0038", path)
    module = importlib.util.module_from_spec(spec)  # type: ignore[arg-type]
    spec.loader.exec_module(module)  # type: ignore[union-attr]
    return module


def _rebuild_sql(with_text: bool) -> str:
    m = _languages_migration()
    sql = m._rebuild(m.OTHER_NEW, m.NEW_LANGS)
    if not with_text:
        return sql
    body = "public.f_ml_tsv(tr.es_body, tr.en_body, tr.other_body) AS body,"
    trigrams = "lower(concat_ws(' ', tr.all_titles, "
    joined = ") tr\n        WHERE l.id = p_id"
    for part in (body, trigrams, joined):
        assert sql.count(part) == 1, f"migration 0038's search function changed: {part!r}"
    # language-neutral words, lowered and without accents as the query is ("Mégane" -> "megane")
    sql = sql.replace(
        body,
        "public.f_ml_tsv(tr.es_body, tr.en_body, tr.other_body)\n"
        "                || public.f_ml_tsv(NULL, NULL, codes.words) AS body,",
    )
    # and in the misspelling fallback too
    sql = sql.replace(trigrams, "lower(concat_ws(' ', tr.all_titles, codes.words, ")
    # each value twice: split where the query splits it ("1K0.615.301" -> 1k0 615 301), and run
    # together, for the number typed without its dots
    return sql.replace(
        joined,
        f""") tr
        CROSS JOIN LATERAL (
            SELECT string_agg(
                regexp_replace(v, '[^[:alnum:]]+', ' ', 'g') || ' '
                    || regexp_replace(v, '[^[:alnum:]]+', '', 'g'),
                ' '
            ) AS words
            FROM (
                SELECT DISTINCT l.attributes ->> d.key AS v
                FROM attribute_definitions d
                WHERE {APPLIES} AND l.attributes ? d.key
            ) own
        ) codes
        WHERE l.id = p_id""",
    )


def _types(types: Sequence[str]) -> None:
    listed = ", ".join(f"'{t}'" for t in types)
    op.execute("ALTER TABLE attribute_definitions DROP CONSTRAINT ck_attribute_definitions_type")
    op.execute(
        "ALTER TABLE attribute_definitions ADD CONSTRAINT ck_attribute_definitions_type "
        f"CHECK (type IN ({listed}))"
    )


def _listing_trigger(columns: str) -> None:
    op.execute("DROP TRIGGER IF EXISTS listings_search_rebuild ON listings")
    op.execute(
        f"""
        CREATE TRIGGER listings_search_rebuild
        AFTER INSERT OR UPDATE OF {columns} ON listings
        FOR EACH ROW EXECUTE FUNCTION public.trg_listing_search_listing()
        """
    )


def upgrade() -> None:
    _types(NEW_TYPES)
    op.execute(_rebuild_sql(with_text=True))
    _listing_trigger("category_id, location_id, attributes")
    # no ad has a text value yet: nothing to rebuild


def downgrade() -> None:
    # every text field of an ad in one update, only its own ones (a same-named field of another kind
    # keeps its value); the trigger still on attributes rebuilds each document without them
    own_keys = f"""ARRAY(
        SELECT d.key FROM attribute_definitions d JOIN categories c ON c.id = l.category_id WHERE {APPLIES}
    )"""
    op.execute(
        f"UPDATE listings l SET attributes = l.attributes - {own_keys} WHERE l.attributes ?| {own_keys}"
    )
    op.execute("DELETE FROM attribute_definitions WHERE type = 'text'")
    _types(OLD_TYPES)
    _listing_trigger("category_id, location_id")
    op.execute(_rebuild_sql(with_text=False))
