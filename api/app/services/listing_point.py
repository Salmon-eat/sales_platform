"""Where an ad sits on the map, and whether that spot may be shown to strangers.

An ad always gets a point for the radius search: the town's (or village's) own point by default. Only a
pin the author put on the map on purpose is the ad's real place; the "near me" search and the map use
those alone, so a town-centre copy never passes for an address and an old point of unknown origin is
never published by accident.

One policy for the author's form and the admin's form: an absent pin keeps what the ad has, an explicit
null drops the pin, a value is a new published pin.
"""

from dataclasses import dataclass
from typing import Any

from geoalchemy2 import Geography
from geoalchemy2.elements import WKTElement
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.listing import POINT_SOURCES, Listing
from app.models.location import Location
from app.schemas.listing import PointIn

PIN, TOWN, UNKNOWN = "pin", "town", "unknown"
assert {PIN, TOWN, UNKNOWN} == set(POINT_SOURCES)

# a pin belongs to the chosen town: a big municipality still fits, a slip of the finger to another
# province does not
PIN_MAX_FROM_TOWN_M = 30_000


class PinTooFar(ValueError):
    """The pin is not in or near the chosen town."""


@dataclass(frozen=True)
class PinChange:
    """What the form said about the pin: nothing (keep), drop it, or a new one."""

    given: bool
    pin: PointIn | None = None

    @classmethod
    def of(cls, data: Any) -> "PinChange":
        return cls(given="pin" in data.model_fields_set, pin=data.pin)


@dataclass(frozen=True)
class Placement:
    geog: Any  # a new WKT point, or the row's own value kept as it is
    source: str


def as_geog(point: PointIn | None) -> WKTElement | None:
    return WKTElement(f"POINT({point.lon} {point.lat})", srid=4326) if point else None


async def place(
    session: AsyncSession,
    *,
    listing: Listing | None,
    chosen: Location | None,
    municipality: Location | None,
    change: PinChange,
) -> Placement:
    """The point and its origin for an ad being saved in `chosen` (a town or a village; None = all of
    Spain). Every query runs here, before the caller touches the row."""
    if chosen is None:
        return Placement(None, TOWN)
    same_town = listing is not None and municipality is not None and listing.location_id == municipality.id
    if change.given and change.pin is not None:
        await _check_near(session, change.pin, municipality or chosen)
        return Placement(as_geog(change.pin), PIN)
    if not change.given and same_town and listing.point_source == PIN:
        # an edit of the text leaves the pin; an old point nobody confirmed becomes the chosen place's
        # own (the ad keeps only the municipality, so a village change could not be noticed otherwise)
        return Placement(listing.geog, PIN)
    return Placement(await _town_point(session, chosen), TOWN)


async def point_of(session: AsyncSession, geog_column: Any, where: Any) -> PointIn | None:
    geom = func.ST_GeomFromWKB(func.ST_AsBinary(geog_column))
    row = (await session.execute(select(func.ST_Y(geom), func.ST_X(geom)).where(where))).first()
    return PointIn(lat=row[0], lon=row[1]) if row and row[0] is not None else None


async def _town_point(session: AsyncSession, place: Location) -> WKTElement | None:
    return as_geog(await point_of(session, Location.geog, Location.id == place.id))


async def _check_near(session: AsyncSession, pin: PointIn, town: Location) -> None:
    near = await session.scalar(
        select(
            func.ST_DWithin(
                Location.geog,
                cast(func.ST_SetSRID(func.ST_MakePoint(pin.lon, pin.lat), 4326), Geography),
                PIN_MAX_FROM_TOWN_M,
            )
        ).where(Location.id == town.id)
    )
    # a town without a point of its own cannot be checked; the pin is the only place the ad has then
    if near is False:
        raise PinTooFar()


async def public_point(session: AsyncSession, listing: Listing) -> PointIn | None:
    """Where a stranger may see the ad: its published pin, else only its municipality."""
    if listing.point_source == PIN:
        return await point_of(session, Listing.geog, Listing.id == listing.id)
    if listing.location_id is None:
        return None
    return await point_of(session, Location.geog, Location.id == listing.location_id)


def published_pin(listing: Listing, point: PointIn | None) -> PointIn | None:
    """The point the form shows back as the author's pin: only one they put there themselves."""
    return point if listing.point_source == PIN else None
