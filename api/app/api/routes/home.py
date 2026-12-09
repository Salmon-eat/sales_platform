"""Everything the home page shows, in one request: the sections, the newest ads, a row of newest ads for
the sections flagged home_strip, the paid TOP ads and a row of firms.
The TOP block is advertising, so the page labels it as such; the same ads also come first in their
section and in the search."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.api.deps import RedisDep, SessionDep
from app.models import Category, Listing, Section
from app.models.i18n import tr
from app.models.listing import is_on_offer
from app.schemas.common import Lang
from app.schemas.home import HomeOut, HomeSection, HomeStrip, HomeTotals
from app.services import companies
from app.services.cache import cached
from app.services.listings import public_cards

router = APIRouter(tags=["home"])

FRESH = 12
STRIP = 8
TOP = 10
COMPANIES = 8
CATEGORY_HINTS = 4
CACHE_TTL = 60


@router.get("/home", response_model=HomeOut)
async def home(session: SessionDep, redis: RedisDep, lang: Annotated[Lang, Query()] = "es") -> HomeOut:
    """Cached for a minute: the page is the same for everyone who speaks the same language."""
    return await cached(redis, "home", {"lang": lang}, CACHE_TTL, HomeOut, lambda: _build(session, lang))


async def _build(session: SessionDep, lang: str) -> HomeOut:
    active = is_on_offer()
    today = datetime.now(UTC) - timedelta(days=1)

    total = await session.scalar(select(func.count()).select_from(Listing).where(active)) or 0
    fresh_count = (
        await session.scalar(
            select(func.count()).select_from(Listing).where(active, Listing.published_at >= today)
        )
        or 0
    )

    counts = dict(
        (
            await session.execute(
                select(Listing.section_id, func.count()).where(active).group_by(Listing.section_id)
            )
        ).all()
    )
    # only the board's own sections; the agency's service pages are not a pile of listings to count
    sections = (
        await session.scalars(
            select(Section)
            .where(Section.is_enabled.is_(True), Section.kind == "listings")
            .order_by(Section.sort)
        )
    ).all()
    top_categories = (
        await session.scalars(
            select(Category).where(Category.parent_id.is_(None)).order_by(Category.sort, Category.id)
        )
    ).all()

    blocks = [
        HomeSection(
            key=section.key,
            slug=section.slug[lang],
            name=tr(section.name, lang),
            count=counts.get(section.id, 0),
            categories=[
                {"slug": c.slug[lang], "name": tr(c.name, lang)}
                for c in top_categories
                if c.section_id == section.id
            ][:CATEGORY_HINTS],
        )
        for section in sections
    ]

    fresh_rows = (await session.scalars(_newest().where(active).limit(FRESH))).all()

    strip_rows = []
    for section in sections:
        if not section.home_strip:
            continue
        in_section = _newest().where(active, Listing.section_id == section.id).limit(STRIP)
        rows = (await session.scalars(in_section)).all()
        if rows:
            strip_rows.append((section, rows))

    # random order, so every paying advertiser gets seen; the minute-long cache keeps one order a minute
    top_rows = (
        await session.scalars(
            _cards_query()
            .where(active, Listing.promoted_until > func.now())
            .order_by(func.random())
            .limit(TOP)
        )
    ).all()

    # every card on the page is built in one go: the lookups behind a card run once, not once per row
    unique = {row.id: row for row in [*fresh_rows, *top_rows, *(r for _, rows in strip_rows for r in rows)]}
    built = dict(zip(unique, await public_cards(session, list(unique.values()), lang), strict=True))

    def cards_of(rows) -> list:
        return [built[row.id] for row in rows]

    return HomeOut(
        totals=HomeTotals(listings=total, today=fresh_count, sections=len(blocks)),
        sections=blocks,
        fresh=cards_of(fresh_rows),
        strips=[
            HomeStrip(
                key=section.key,
                slug=section.slug[lang],
                name=tr(section.name, lang),
                listings=cards_of(rows),
            )
            for section, rows in strip_rows
        ],
        top=cards_of(top_rows),
        # the same order as the catalogue the row leads to, so "see all" continues the row
        companies=(await companies.catalogue(session, lang, per_page=COMPANIES))["items"],
    )


def _cards_query():
    return select(Listing).options(selectinload(Listing.translations))


def _newest():
    """Newest first; a bumped ad counts as new again."""
    return _cards_query().order_by(
        func.coalesce(Listing.bumped_at, Listing.published_at).desc(), Listing.id.desc()
    )
