"""Public listings: search with filters and facets, counters, autocomplete, query understanding."""

from datetime import datetime
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import RedisDep, SessionDep
from app.core.busy import Gate
from app.core.config import settings
from app.models import Category, Listing
from app.models.listing import is_on_offer, owner_still_here
from app.schemas.common import Lang
from app.schemas.listing import ListingCard, ListingStats
from app.schemas.pages import CompareItem
from app.schemas.search import NearbyIn, SearchResponse, SuggestResponse
from app.search.backend import Near
from app.search.service import raw_params, search_listings
from app.search.suggest import suggest as build_suggest
from app.search.understanding import get_dictionary, understand
from app.seo.listing_page import attribute_values
from app.services.listings import public_cards

router = APIRouter(tags=["listings"])

MADRID = ZoneInfo("Europe/Madrid")
TIER1_KEYS = {"lang", "section", "category", "location", "per_page"}
# a town's radius and the sort mean nothing around the visitor's own spot: nearest first, always
NEAR_UNUSED = {"radius", "sort"}
# list searches are the heaviest public work (filters, facets, counts): a few at a time per process
SEARCHES = Gate(settings.search_concurrency)


@router.get("/listings", response_model=SearchResponse)
async def listings(
    request: Request,
    session: SessionDep,
    redis: RedisDep,
    lang: Lang = "es",
    section: Annotated[str | None, Query(max_length=50, description="section key: empleo, servicios")] = None,
    category: Annotated[
        str | None, Query(max_length=120, description="category slug in `lang` or Spanish")
    ] = None,
    location: Annotated[str | None, Query(max_length=120, description="location slug")] = None,
    per_page: Annotated[int, Query(ge=1, le=50)] = 20,
) -> SearchResponse:
    """List + facets + total (spec §9).

    Tier 2/3 filters and q/sort/page come as query params (spec §5); unknown keys and values are ignored.
    `canonical_query` is the normalized query string: pages redirect when it differs from the request.
    """
    raw = raw_params([(k, v) for k, v in request.query_params.multi_items() if k not in TIER1_KEYS])
    async with SEARCHES.enter():
        return await search_listings(
            session,
            redis,
            lang=lang,
            section_key=section,
            category_slug=category,
            location_slug=location,
            raw=raw,
            per_page=per_page,
        )


@router.post("/listings/nearby", response_model=SearchResponse)
async def nearby(body: NearbyIn, response: Response, session: SessionDep, redis: RedisDep) -> SearchResponse:
    """ "Near me": the list page's search around the visitor's own spot, nearest first.

    A POST so the spot stays out of links, browser history, access logs and caches; the answer is for
    this visitor alone and for no search engine.
    """
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Robots-Tag"] = "noindex"
    raw = {k: v for k, v in body.params.items() if k not in TIER1_KEYS and k not in NEAR_UNUSED}
    async with SEARCHES.enter():
        return await search_listings(
            session,
            redis,
            lang=body.lang,
            section_key=body.section,
            category_slug=body.category,
            location_slug=None,
            raw=raw,
            per_page=body.per_page,
            near=Near(lat=body.lat, lon=body.lon, radius_m=body.radius_m),
        )


@router.get("/listings/stats", response_model=ListingStats)
async def stats(
    session: SessionDep,
    section: Annotated[str | None, Query(max_length=50)] = None,
    category: Annotated[str | None, Query(max_length=100)] = None,
) -> ListingStats:
    conds = [is_on_offer()]
    if category:
        ids = select(Category.id).where(Category.slug["es"].astext == category)
        conds.append(
            or_(
                Listing.category_id.in_(ids),
                Listing.category_id.in_(select(Category.id).where(Category.parent_id.in_(ids))),
            )
        )
    start_of_day = datetime.now(MADRID).replace(hour=0, minute=0, second=0, microsecond=0)
    total, today = (
        await session.execute(
            select(func.count(), func.count().filter(Listing.published_at >= start_of_day)).where(*conds)
        )
    ).one()
    return ListingStats(total=total, today=today)


MAX_CARD_IDS = 100
# a table wider than four cars is not read on a phone
MAX_COMPARE = 4
# the largest value of an integer column: a longer number is no id of ours
MAX_ID = 2**31 - 1


def parse_ids(ids: str, limit: int) -> list[int]:
    """ "12,7,31" -> [12, 7, 31]: plain digits only (not "²" or "٣", which isdigit() lets through),
    within the column's range, each once, in the order given."""
    wanted = [int(part) for part in ids.split(",") if part.strip().isascii() and part.strip().isdecimal()]
    return list(dict.fromkeys(i for i in wanted if 0 < i <= MAX_ID))[:limit]


# statuses a visitor may have seen the ad in: it was on the site, and now it is paused, over or sold
WAS_PUBLIC = ("active", "paused", "expired", "closed")


@router.get("/listings/cards", response_model=list[ListingCard])
async def cards(
    session: SessionDep,
    ids: Annotated[str, Query(max_length=1000, description="comma-separated listing ids, e.g. 12,7,31")],
    lang: Lang = "es",
    with_closed: Annotated[
        bool, Query(description="also ads that were public and are no longer (history: shown as inactive)")
    ] = False,
) -> list[ListingCard]:
    """Listings by id, in the order given: saved listings, application history, viewed history (spec §10).

    Normally only active ones; ids of closed or removed listings are left out and the client shows them as
    no longer available. With with_closed the ones that were once public come back too, marked inactive.
    Drafts, ads waiting for moderation and rejected ones never do.
    """
    wanted = parse_ids(ids, MAX_CARD_IDS)
    if not wanted:
        return []
    statuses = WAS_PUBLIC if with_closed else ("active",)
    rows = (
        await session.scalars(
            select(Listing)
            .where(Listing.id.in_(wanted), Listing.status.in_(statuses), owner_still_here())
            .options(selectinload(Listing.translations))
        )
    ).all()
    order = {listing_id: i for i, listing_id in enumerate(wanted)}
    return await public_cards(session, sorted(rows, key=lambda row: order[row.id]), lang)


@router.get("/listings/compare", response_model=list[CompareItem])
async def compare(
    session: SessionDep,
    ids: Annotated[str, Query(max_length=100, description="comma-separated listing ids, at most 4")],
    lang: Lang = "es",
) -> list[CompareItem]:
    """Ads side by side (cars first of all): the cards and their characteristics, in the order given.
    Only ads on show now and of the first one's compare group (its kind; for spare parts also the kind
    of part); the rest are left out, as in /listings/cards."""
    wanted = parse_ids(ids, MAX_COMPARE)
    if not wanted:
        return []
    rows = (
        await session.scalars(
            select(Listing)
            .where(Listing.id.in_(wanted), is_on_offer(), owner_still_here())
            .options(selectinload(Listing.translations))
        )
    ).all()
    rows = sorted(rows, key=lambda row: wanted.index(row.id))
    cards = await public_cards(session, rows, lang)
    # one group side by side (cars with cars, brakes with brakes): the first pick sets which
    first = cards[0].compare_group if cards else None
    kept = [(row, card) for row, card in zip(rows, cards, strict=True) if card.compare_group == first]
    return [
        CompareItem(
            card=card,
            attributes=await attribute_values(
                session, row, await session.get(Category, row.category_id), lang
            ),
        )
        for row, card in kept
    ]


@router.get("/suggest", response_model=SuggestResponse)
async def suggest(
    session: SessionDep,
    redis: RedisDep,
    q: Annotated[str, Query(min_length=2, max_length=100)],
    lang: Lang = "es",
) -> SuggestResponse:
    """Autocomplete from 2 characters; cached per (lang, prefix) for 10 minutes."""
    return await build_suggest(session, redis, q, lang)


@router.get("/search/understand")
async def understand_query(
    session: SessionDep,
    redis: RedisDep,
    q: Annotated[str, Query(min_length=1, max_length=200)],
    lang: Lang = "es",
    section: Annotated[str | None, Query(max_length=50)] = None,
) -> dict:
    """Debug view of query understanding: which profession/place were recognized and what is left."""
    u = understand(await get_dictionary(session, redis), q, section)
    return {
        "category": {"id": u.category.id, "slug": u.category.slug.get(lang), "key": u.category.slug["es"]}
        if u.category
        else None,
        "location": {"slug": u.place.slug, "level": u.place.level} if u.place else None,
        "rest_q": u.rest,
        "complete": u.complete,
    }
