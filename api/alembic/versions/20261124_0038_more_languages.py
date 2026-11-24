"""three more site languages: Portuguese, French and German

- the language columns accept pt, fr and de;
- search reads texts, category names and synonyms in the new languages (they go to the
  language-neutral "other" part of the document, like Ukrainian and Russian);
- a place found by its name in any of the languages (Sevilha, Séville).

Revision ID: 0038
Revises: 0037
Create Date: 2026-11-24
"""
from collections.abc import Sequence

from alembic import op

revision: str = "0038"
down_revision: str | None = "0037"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_LANGS = ("es", "en", "uk", "ru")
NEW_LANGS = ("es", "en", "pt", "fr", "de", "uk", "ru")
# languages without their own text-search dictionary in the document: simple words only
OTHER_OLD = ("uk", "ru")
OTHER_NEW = ("pt", "fr", "de", "uk", "ru")

# (table, column, constraint name)
LANG_COLUMNS = (
    ("listings", "original_lang", "ck_listings_original_lang"),
    ("listing_translations", "lang", "ck_listing_translations_lang"),
    ("seo_pages", "lang", "ck_seo_pages_lang"),
    ("content_blocks", "lang", "ck_content_blocks_lang"),
    ("synonym_proposals", "lang", "ck_synonym_proposals_lang"),
)


def _in(langs: Sequence[str]) -> str:
    return ", ".join(f"'{code}'" for code in langs)


def _words(alias: str, column: str, langs: Sequence[str]) -> str:
    return ", ".join(f"public.f_jsonb_words({alias}.{column}, '{code}')" for code in langs)


def _names(alias: str, langs: Sequence[str]) -> str:
    return ", ".join(f"{alias}.name ->> '{code}'" for code in langs)


def _rebuild(other: Sequence[str], every: Sequence[str]) -> str:
    return f"""
CREATE OR REPLACE FUNCTION public.rebuild_listing_search(p_id integer) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM listings WHERE id = p_id) THEN
        DELETE FROM listing_search WHERE listing_id = p_id;
        RETURN;
    END IF;

    INSERT INTO listing_search AS s
        (listing_id, tsv_title, tsv_category, tsv_location, tsv_body, tsv_all, trgm_text, updated_at)
    SELECT p_id, x.title, x.cat, x.loc, x.body,
           setweight(x.title, 'A') || setweight(x.cat, 'B') || setweight(x.loc, 'C')
           || setweight(x.body, 'D'),
           x.trgm, now()
    FROM (
        SELECT
            public.f_ml_tsv(tr.es_title, tr.en_title, tr.other_title) AS title,
            public.f_ml_tsv(tr.es_body, tr.en_body, tr.other_body) AS body,
            public.f_ml_tsv(
                concat_ws(' ', c.name ->> 'es', public.f_jsonb_words(c.synonyms, 'es'),
                          public.f_jsonb_words(c.extra_synonyms, 'es'),
                          p.name ->> 'es', public.f_jsonb_words(p.synonyms, 'es')),
                concat_ws(' ', c.name ->> 'en', public.f_jsonb_words(c.synonyms, 'en'),
                          public.f_jsonb_words(c.extra_synonyms, 'en'),
                          p.name ->> 'en', public.f_jsonb_words(p.synonyms, 'en')),
                concat_ws(' ', {_names("c", other)},
                          {_words("c", "synonyms", other)},
                          {_words("c", "extra_synonyms", other)},
                          {_names("p", other)},
                          {_words("p", "synonyms", other)})
            ) AS cat,
            to_tsvector('simple'::regconfig, concat_ws(' ', m.search_text, pr.search_text)) AS loc,
            public.f_unaccent(lower(concat_ws(' ', tr.all_titles, {_names("c", every)}))) AS trgm
        FROM listings l
        JOIN categories c ON c.id = l.category_id
        LEFT JOIN categories p ON p.id = c.parent_id
        LEFT JOIN locations m ON m.id = l.location_id
        LEFT JOIN locations pr ON pr.id = m.parent_id
        CROSS JOIN LATERAL (
            SELECT
                string_agg(t.title, ' ') FILTER (WHERE t.lang = 'es') AS es_title,
                string_agg(t.title, ' ') FILTER (WHERE t.lang = 'en') AS en_title,
                string_agg(t.title, ' ') FILTER (WHERE t.lang IN ({_in(other)})) AS other_title,
                string_agg(concat_ws(' ', t.description, t.requirements, t.conditions), ' ')
                    FILTER (WHERE t.lang = 'es') AS es_body,
                string_agg(concat_ws(' ', t.description, t.requirements, t.conditions), ' ')
                    FILTER (WHERE t.lang = 'en') AS en_body,
                string_agg(concat_ws(' ', t.description, t.requirements, t.conditions), ' ')
                    FILTER (WHERE t.lang IN ({_in(other)})) AS other_body,
                string_agg(t.title, ' ') AS all_titles
            FROM listing_translations t
            WHERE t.listing_id = l.id
        ) tr
        WHERE l.id = p_id
    ) x
    ON CONFLICT (listing_id) DO UPDATE SET
        tsv_title = EXCLUDED.tsv_title,
        tsv_category = EXCLUDED.tsv_category,
        tsv_location = EXCLUDED.tsv_location,
        tsv_body = EXCLUDED.tsv_body,
        tsv_all = EXCLUDED.tsv_all,
        trgm_text = EXCLUDED.trgm_text,
        updated_at = now();
END $$
"""


def _place_search_text(langs: Sequence[str]) -> None:
    """search_text is a generated column: changing its formula means building it again."""
    names = " || ' ' || ".join(f"coalesce(names->>'{code}', '')" for code in langs)
    op.execute("ALTER TABLE locations DROP COLUMN search_text")
    op.execute(
        f"""
        ALTER TABLE locations ADD COLUMN search_text TEXT GENERATED ALWAYS AS (
            public.f_unaccent(lower({names} || ' ' || public.f_text_join(aliases)))
        ) STORED
        """
    )
    op.execute("CREATE INDEX ix_locations_search_text_trgm ON locations USING gin (search_text gin_trgm_ops)")


def _switch(langs: Sequence[str], other: Sequence[str]) -> None:
    for table, column, name in LANG_COLUMNS:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT {name}")
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({column} IN ({_in(langs)}))")
    _place_search_text(langs)
    op.execute(_rebuild(other, langs))
    op.execute("SELECT public.rebuild_listing_search(id) FROM listings")


def upgrade() -> None:
    _switch(NEW_LANGS, OTHER_NEW)


def downgrade() -> None:
    # texts in the new languages go; a listing written only in one of them falls back to Spanish
    for table, column, _ in LANG_COLUMNS:
        if table != "listings":
            op.execute(f"DELETE FROM {table} WHERE {column} NOT IN ({_in(OLD_LANGS)})")
    op.execute(f"UPDATE listings SET original_lang = 'es' WHERE original_lang NOT IN ({_in(OLD_LANGS)})")
    _switch(OLD_LANGS, OTHER_OLD)
