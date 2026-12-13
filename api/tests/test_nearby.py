"""The "near me" search: pinned ads within the radius only, nearest first, nothing cached or indexed."""

import math

import httpx
from geoalchemy2.elements import WKTElement
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Listing
from tests.factories import Make

# the visitor stands at Sol, Madrid
HERE = (40.4168, -3.7038)


def north(metres: float) -> tuple[float, float]:
    """A spot straight north of HERE; a degree of latitude is about 111.2 km."""
    return HERE[0] + metres / 111_195, HERE[1]


async def ad(make: Make, at: tuple[float, float], source: str = "pin", scope: str = "local") -> Listing:
    madrid = await make.town(*HERE) if scope == "local" else None
    listing = await make.listing(
        None,
        location_scope=scope,
        location_id=madrid.id if madrid else None,
        geog=WKTElement(f"POINT({at[1]} {at[0]})", srid=4326) if at else None,
        point_source=source,
    )
    return listing


async def ids_near(api: httpx.AsyncClient, radius_m: int = 600, **extra: object) -> list[int]:
    body = {"lat": HERE[0], "lon": HERE[1], "radius_m": radius_m, **extra}
    response = await api.post("/v1/listings/nearby", json=body)
    assert response.status_code == 200, response.text
    return [item["id"] for item in response.json()["items"]]


async def test_only_pinned_ads_inside_the_radius_nearest_first(
    api: httpx.AsyncClient, db: AsyncSession, make: Make
) -> None:
    inside_far = await ad(make, north(590))
    inside_near = await ad(make, north(100))
    outside = await ad(make, north(615))
    town_copy = await ad(make, north(50), source="town")
    unknown = await ad(make, north(50), source="unknown")
    spain_wide = await ad(make, north(50), scope="spain_wide")
    await db.flush()

    found = await ids_near(api)
    assert found[:2] == [inside_near.id, inside_far.id]
    for hidden in (outside, town_copy, unknown, spain_wide):
        assert hidden.id not in found


async def test_the_answer_carries_the_pins_and_is_never_cached(
    api: httpx.AsyncClient, db: AsyncSession, make: Make
) -> None:
    near = await ad(make, north(200))
    await db.flush()
    response = await api.post("/v1/listings/nearby", json={"lat": HERE[0], "lon": HERE[1]})
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-robots-tag"] == "noindex"
    data = response.json()
    pin = next(p for p in data["pins"] if p["id"] == near.id)
    assert math.isclose(pin["lat"], north(200)[0], abs_tol=1e-6)
    card = next(i for i in data["items"] if i["id"] == near.id)
    assert card["distance_km"] == 0.2


async def test_a_radius_typed_in_km_is_taken(api: httpx.AsyncClient) -> None:
    body = {"lat": HERE[0], "lon": HERE[1], "radius_m": 7_500}
    assert (await api.post("/v1/listings/nearby", json=body)).status_code == 200


async def test_a_bigger_radius_reaches_further(api: httpx.AsyncClient, db: AsyncSession, make: Make) -> None:
    far = await ad(make, north(1500))
    await db.flush()
    assert far.id not in await ids_near(api, 1000)
    assert far.id in await ids_near(api, 2000)


async def test_odd_input_is_refused(api: httpx.AsyncClient) -> None:
    for body in (
        {"lat": HERE[0], "lon": HERE[1], "radius_m": 50},  # closer than any ad's point is told
        {"lat": HERE[0], "lon": HERE[1], "radius_m": 60_000},  # beyond "near"
        {"lat": 48.85, "lon": 2.35},  # Paris: outside Spain
        {"lat": "abc", "lon": HERE[1]},
    ):
        assert (await api.post("/v1/listings/nearby", json=body)).status_code == 422
