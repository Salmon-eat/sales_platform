"""The "where" menu lists every place with an active ad: provinces, towns and villages, with counts."""

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Location
from app.services.places_with_ads import TOWN_MIN_POPULATION
from tests.factories import Make


async def test_places_with_ads_are_grouped_and_counted(
    api: httpx.AsyncClient, db: AsyncSession, make: Make
) -> None:
    town = await make.town(40.41, -3.70)
    town.population = TOWN_MIN_POPULATION
    village = await make.town(40.50, -3.60)
    village.population = TOWN_MIN_POPULATION - 1
    empty = await make.town(40.60, -3.50)
    for place, n in ((town, 2), (village, 1)):
        for _ in range(n):
            await make.listing(None, location_scope="local", location_id=place.id)
    await make.listing(None, status="closed", location_scope="local", location_id=empty.id)
    await make.listing(None)  # all of Spain
    await db.flush()

    data = (await api.get("/v1/locations/with-ads", params={"lang": "es"})).json()
    towns = {p["slug"]: p["count"] for p in data["towns"]}
    villages = {p["slug"]: p["count"] for p in data["villages"]}
    assert towns.get(town.slug) == 2
    assert villages.get(village.slug) == 1
    assert empty.slug not in towns and empty.slug not in villages  # a closed ad does not count
    provinces = {p["slug"]: p["count"] for p in data["provinces"]}
    town_province = await db.get(Location, town.parent_id)
    assert provinces.get(town_province.slug) == 2  # the sum of its towns
    assert data["spain_wide"] >= 1


async def test_an_unknown_section_is_a_404(api: httpx.AsyncClient) -> None:
    assert (await api.get("/v1/locations/with-ads", params={"section": "nope"})).status_code == 404
