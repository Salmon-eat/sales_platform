"""Where the ads are: every province and municipality with an active ad, for the "where" menu.

The menu used to list the biggest towns, so a visitor could pick one with nothing in it. Now it lists
the places that have something for the page the visitor is on (its section and category), each with
its count. An ad is filed under its municipality, so villages inside one (localidades) cannot be told
apart; a municipality is called a town from TOWN_MIN_POPULATION people, a village below.
"""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models import Category, Listing, Location, Section
from app.models.i18n import tr
from app.models.listing import is_on_offer
from app.schemas.location import PlaceCount, PlacesWithAds

# Spain's statistics call a municipality of 10 000 people or more urban
TOWN_MIN_POPULATION = 10_000


async def places_with_ads(
    session: AsyncSession, lang: str, section: Section | None, category: Category | None
) -> PlacesWithAds:
    conds = [is_on_offer()]
    if section is not None:
        conds.append(Listing.section_id == section.id)
    if category is not None:
        children = select(Category.id).where(Category.parent_id == category.id)
        conds.append(Listing.category_id.in_(children) | (Listing.category_id == category.id))

    counts = (
        select(Listing.location_id.label("id"), func.count().label("n"))
        .where(*conds, Listing.location_scope == "local")
        .group_by(Listing.location_id)
        .subquery()
    )
    province = aliased(Location)
    rows = (
        await session.execute(
            select(Location, province, counts.c.n)
            .join(counts, counts.c.id == Location.id)
            .outerjoin(province, province.id == Location.parent_id)
            .order_by(counts.c.n.desc(), Location.population.desc().nulls_last())
        )
    ).all()

    towns: list[PlaceCount] = []
    villages: list[PlaceCount] = []
    by_province: dict[int, tuple[Location, int]] = {}
    for town, parent, n in rows:
        place = PlaceCount(
            level=town.level,
            slug=town.slug,
            name=tr(town.names, lang),
            count=n,
            province=tr(parent.names, lang) if parent else None,
        )
        (towns if (town.population or 0) >= TOWN_MIN_POPULATION else villages).append(place)
        if parent is not None:
            seen = by_province.get(parent.id)
            by_province[parent.id] = (parent, n + (seen[1] if seen else 0))

    provinces = [
        PlaceCount(level=p.level, slug=p.slug, name=tr(p.names, lang), count=n)
        for p, n in sorted(by_province.values(), key=lambda pair: -pair[1])
    ]
    spain_wide = await session.scalar(
        select(func.count()).select_from(Listing).where(*conds, Listing.location_scope == "spain_wide")
    )
    return PlacesWithAds(provinces=provinces, towns=towns, villages=villages, spain_wide=spain_wide or 0)
