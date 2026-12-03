"""Removing whole sections from the board, with everything that belongs to them.

A section is not just switched off here: its categories, field definitions, ads (with photos, chats,
reports and translations), saved searches, SEO pages, old slugs and search misses all go, so nothing
points at a section the site no longer has. Rows that only refer to an ad or a category in passing
(applications, reviews) keep their own data and lose the link, as their foreign keys already say.
"""

from dataclasses import dataclass, field

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services import photos as photo_files


@dataclass
class Removal:
    """What a removal touches; counted before anything is deleted, so a dry run shows the same numbers."""

    sections: list[str] = field(default_factory=list)
    categories: int = 0
    listings: int = 0
    photos: int = 0
    saved_searches: int = 0
    seo_pages: int = 0


async def _column(db: AsyncSession, sql: str, **params: object) -> list:
    return list((await db.scalars(text(sql), params)).all())


async def remove_sections(db: AsyncSession, keys: list[str], *, apply: bool) -> Removal:
    """Count (and with apply=True delete) the sections with these keys and all they hold."""
    sections = await _column(db, "SELECT id FROM sections WHERE key = ANY(:keys)", keys=keys)
    found = await _column(db, "SELECT key FROM sections WHERE id = ANY(:ids)", ids=sections)
    categories = await _column(db, "SELECT id FROM categories WHERE section_id = ANY(:ids)", ids=sections)
    listings = await _column(
        db,
        "SELECT id FROM listings WHERE section_id = ANY(:s) OR category_id = ANY(:c)",
        s=sections,
        c=categories,
    )
    paths = await _column(db, "SELECT path FROM listing_photos WHERE listing_id = ANY(:ids)", ids=listings)
    removal = Removal(
        sections=found,
        categories=len(categories),
        listings=len(listings),
        photos=len(paths),
        saved_searches=await db.scalar(
            text("SELECT count(*) FROM saved_searches WHERE section_key = ANY(:keys)"), {"keys": found}
        ),
        seo_pages=await db.scalar(
            text("SELECT count(*) FROM seo_pages WHERE section_key = ANY(:keys)"), {"keys": found}
        ),
    )
    if not apply or not sections:
        return removal

    by_listing = {"ids": listings}
    # tables that name an ad without a foreign key, then the ads (photos, chats, reports cascade)
    for table in ("favorites", "analytics_events", "orders"):
        await db.execute(text(f"DELETE FROM {table} WHERE listing_id = ANY(:ids)"), by_listing)  # noqa: S608
    await db.execute(text("DELETE FROM listings WHERE id = ANY(:ids)"), by_listing)

    by_key = {"keys": found}
    await db.execute(text("DELETE FROM saved_searches WHERE section_key = ANY(:keys)"), by_key)
    await db.execute(text("DELETE FROM seo_pages WHERE section_key = ANY(:keys)"), by_key)
    await db.execute(text("DELETE FROM search_misses WHERE section = ANY(:keys)"), by_key)
    await db.execute(
        text(
            "DELETE FROM slug_history WHERE (entity_type = 'section' AND entity_id = ANY(:s))"
            " OR (entity_type = 'category' AND entity_id = ANY(:c))"
        ),
        {"s": sections, "c": categories},
    )
    await db.execute(
        text(
            "UPDATE companies SET category_ids = ARRAY(SELECT unnest(category_ids) EXCEPT SELECT unnest(:c))"
            " WHERE category_ids && :c"
        ),
        {"c": categories},
    )
    # a category may be another's parent (RESTRICT), so leaves go first
    left = text("SELECT count(*) FROM categories WHERE section_id = ANY(:s)")
    while await db.scalar(left, {"s": sections}):
        await db.execute(
            text(
                "DELETE FROM categories c WHERE c.section_id = ANY(:s)"
                " AND NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = c.id)"
            ),
            {"s": sections},
        )
    # field definitions go with their section
    await db.execute(text("DELETE FROM sections WHERE id = ANY(:s)"), {"s": sections})
    await db.commit()

    for path in paths:  # files last: a failed transaction must not leave ads without pictures
        photo_files.delete(path)
    return removal
