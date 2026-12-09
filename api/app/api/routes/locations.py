from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query, status
from sqlalchemy import select
from sqlalchemy.orm import aliased

from app.api.deps import RedisDep, SessionDep
from app.core.config import settings
from app.models import Location, PostalCode, Section
from app.models.i18n import tr
from app.schemas.common import Lang
from app.schemas.location import LocationOut, LocationRef, PlacesWithAds, PostalPlace
from app.search.service import resolve_category
from app.services.cache import cached
from app.services.locations import coords
from app.services.places_with_ads import places_with_ads

router = APIRouter(prefix="/locations", tags=["locations"])


@router.get("/popular", response_model=list[LocationRef])
async def popular(
    session: SessionDep,
    lang: Lang = "es",
    limit: Annotated[int, Query(ge=1, le=50)] = 50,
) -> list[LocationRef]:
    """Municipalities for filters and navigation.

    TODO(stage 3): cities with active listings first, then by population (spec §3, §9).
    """
    rows = await session.scalars(
        select(Location)
        .where(Location.level == "municipio")
        .order_by(Location.population.desc().nulls_last())
        .limit(limit)
    )
    return [LocationRef(id=r.id, level=r.level, slug=r.slug, name=tr(r.names, lang)) for r in rows]


@router.get("/with-ads", response_model=PlacesWithAds)
async def with_ads(
    session: SessionDep,
    redis: RedisDep,
    lang: Lang = "es",
    section: Annotated[str | None, Query(max_length=50)] = None,
    category: Annotated[str | None, Query(max_length=120, description="slug in `lang` or Spanish")] = None,
) -> PlacesWithAds:
    """Every province and municipality with an active ad of the section (and category), with counts."""
    found = await session.scalar(select(Section).where(Section.key == section)) if section else None
    if section and found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Unknown section {section!r}")
    chosen = await resolve_category(session, found, category, lang) if category else None
    return await cached(
        redis,
        "places-with-ads",
        {"lang": lang, "section": section, "category": chosen.id if chosen else None},
        settings.facets_cache_ttl,
        PlacesWithAds,
        lambda: places_with_ads(session, lang, found, chosen),
    )


@router.get("/provinces", response_model=list[LocationRef])
async def provinces(session: SessionDep, lang: Lang = "es") -> list[LocationRef]:
    """All provinces, by name in the visitor's language: forms that ask "where" at province level."""
    rows = await session.scalars(select(Location).where(Location.level == "provincia"))
    found = [LocationRef(id=r.id, level=r.level, slug=r.slug, name=tr(r.names, lang)) for r in rows]
    return sorted(found, key=lambda place: place.name)


@router.get("/postal/{code}", response_model=list[PostalPlace])
async def by_postal_code(
    code: Annotated[str, Path(pattern=r"^[0-9]{5}$")],
    session: SessionDep,
    lang: Lang = "es",
) -> list[PostalPlace]:
    """Municipalities of a postal code: usually one, a few codes are shared by two towns, an unknown
    code gives an empty list. The search then filters by the municipality like any other town."""
    province = aliased(Location)
    rows = await session.execute(
        select(Location, province.names)
        .join(PostalCode, PostalCode.location_id == Location.id)
        .outerjoin(province, province.id == Location.parent_id)
        .where(PostalCode.code == code)
        .order_by(Location.population.desc().nulls_last())
    )
    return [
        PostalPlace(
            id=town.id,
            level=town.level,
            slug=town.slug,
            name=tr(town.names, lang),
            province=tr(province_names, lang) if province_names else None,
        )
        for town, province_names in rows
    ]


@router.get("/{slug}", response_model=LocationOut)
async def get_location(
    slug: Annotated[str, Path(pattern=r"^[a-z0-9-]{1,120}$")],
    session: SessionDep,
    lang: Lang = "es",
) -> LocationOut:
    lat, lon = coords()
    row = (await session.execute(select(Location, lat, lon).where(Location.slug == slug))).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Location not found")
    location, lat_value, lon_value = row

    parents: list[LocationRef] = []
    parent_id = location.parent_id
    while parent_id is not None:
        parent = await session.get(Location, parent_id)
        if parent is None:
            break
        parents.insert(0, LocationRef(level=parent.level, slug=parent.slug, name=tr(parent.names, lang)))
        parent_id = parent.parent_id

    return LocationOut(
        id=location.id,
        level=location.level,
        slug=location.slug,
        name=tr(location.names, lang),
        ine_code=location.ine_code,
        population=location.population,
        lat=lat_value,
        lon=lon_value,
        parents=parents,
    )
