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
    joined = ") tr\n        WHERE l.id = p_id"
    assert sql.count(body) == 1 and sql.count(joined) == 1, "migration 0038's search function changed"
    sql = sql.replace(
        body,
        "public.f_ml_tsv(tr.es_body, tr.en_body, tr.other_body)\n"
        "                || to_tsvector('simple'::regconfig, coalesce(codes.words, '')) AS body,",
    )
    return sql.replace(
        joined,
        """) tr
        CROSS JOIN LATERAL (
            SELECT string_agg(DISTINCT l.attributes ->> d.key, ' ') AS words
            FROM attribute_definitions d
            WHERE d.type = 'text' AND l.attributes ? d.key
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
    op.execute(
        "UPDATE listings l SET attributes = l.attributes - d.key FROM attribute_definitions d "
        "WHERE d.type = 'text' AND l.attributes ? d.key"
    )
    op.execute("DELETE FROM attribute_definitions WHERE type = 'text'")
    _types(OLD_TYPES)
    _listing_trigger("category_id, location_id")
    op.execute(_rebuild_sql(with_text=False))
