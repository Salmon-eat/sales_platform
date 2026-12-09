"""Only a pin the author put on the map counts as the ad's place; everything else stays a town point."""

import pytest
from geoalchemy2.elements import WKTElement
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Listing, Location
from app.schemas.listing import ListingIn, PointIn
from app.schemas.my import MyListingIn
from app.services.listing_point import PIN, TOWN, UNKNOWN, PinChange, PinTooFar, place, public_point
from tests.factories import Make, everywhere

# Sol, Madrid, and a spot about 400 m away; Toledo is some 70 km south
MADRID = PointIn(lat=40.4168, lon=-3.7038)
NEAR_MADRID = PointIn(lat=40.4200, lon=-3.7010)
TOLEDO = PointIn(lat=39.8628, lon=-4.0273)

KEEP = PinChange(given=False)
DROP = PinChange(given=True, pin=None)


def geog(p: PointIn) -> WKTElement:
    return WKTElement(f"POINT({p.lon} {p.lat})", srid=4326)


async def town(db: AsyncSession, make: Make, at: PointIn) -> Location:
    province = await make.province()
    n = make._next()
    row = Location(
        level="municipio",
        slug=f"town-test-{n}",
        ine_code=f"{province.ine_code}{n:03d}",
        names=everywhere(f"Town {n}"),
        parent_id=province.id,
        geog=geog(at),
    )
    db.add(row)
    await db.flush()
    return row


def coords(value: object) -> PointIn | None:
    """The point a placement carries; the tests only ever give it WKT points."""
    if value is None:
        return None
    assert isinstance(value, WKTElement)
    lon, lat = value.data.removeprefix("POINT(").removesuffix(")").split()
    return PointIn(lat=float(lat), lon=float(lon))


def same(a: PointIn | None, b: PointIn) -> bool:
    return a is not None and abs(a.lat - b.lat) < 1e-6 and abs(a.lon - b.lon) < 1e-6


def test_the_forms_tell_an_absent_pin_from_a_dropped_one() -> None:
    base = {"category_id": 1, "location_id": 1, "lang": "es", "title": "A sofa", "description": "x" * 20}
    assert PinChange.of(MyListingIn(**base)) == KEEP
    assert PinChange.of(MyListingIn(**base, pin=None)) == DROP
    assert PinChange.of(MyListingIn(**base, pin=MADRID.model_dump())).pin == MADRID
    # an old admin page still sends "point" (the town's copy): it must not become a published pin
    admin = {
        "category_id": 1,
        "location_id": 1,
        "translations": [{"lang": "es", "title": "Driver", "description": "x" * 20}],
    }
    assert PinChange.of(ListingIn(**admin, point=MADRID.model_dump())) == KEEP


async def test_a_new_ad_without_a_pin_sits_on_its_town(db: AsyncSession, make: Make) -> None:
    madrid = await town(db, make, MADRID)
    placed = await place(db, listing=None, chosen=madrid, municipality=madrid, change=KEEP)
    assert placed.source == TOWN
    assert same(coords(placed.geog), MADRID)


async def test_a_pin_is_published_as_the_ads_place(db: AsyncSession, make: Make) -> None:
    madrid = await town(db, make, MADRID)
    change = PinChange(given=True, pin=NEAR_MADRID)
    placed = await place(db, listing=None, chosen=madrid, municipality=madrid, change=change)
    assert placed.source == PIN
    assert same(coords(placed.geog), NEAR_MADRID)


async def test_a_pin_far_from_the_town_is_refused(db: AsyncSession, make: Make) -> None:
    madrid = await town(db, make, MADRID)
    with pytest.raises(PinTooFar):
        await place(db, listing=None, chosen=madrid, municipality=madrid, change=PinChange(True, TOLEDO))


async def test_editing_the_text_keeps_the_pin(db: AsyncSession, make: Make) -> None:
    madrid = await town(db, make, MADRID)
    ad = await make.listing(None, location_scope="local", location_id=madrid.id, geog=geog(NEAR_MADRID))
    ad.point_source = PIN
    placed = await place(db, listing=ad, chosen=madrid, municipality=madrid, change=KEEP)
    assert placed.source == PIN
    assert same(coords(placed.geog), NEAR_MADRID)


async def test_an_old_unconfirmed_point_becomes_the_chosen_places(db: AsyncSession, make: Make) -> None:
    # the ad only remembers its municipality: another village of it must not keep the old spot
    madrid = await town(db, make, MADRID)
    village = Location(
        level="localidad",
        slug=f"localidad-test-{make._next()}",
        names=everywhere("Village"),
        parent_id=madrid.id,
        geog=geog(NEAR_MADRID),
    )
    db.add(village)
    await db.flush()
    ad = await make.listing(None, location_scope="local", location_id=madrid.id, geog=geog(MADRID))
    ad.point_source = UNKNOWN
    placed = await place(db, listing=ad, chosen=village, municipality=madrid, change=KEEP)
    assert placed.source == TOWN
    assert same(coords(placed.geog), NEAR_MADRID)


async def test_strangers_see_a_pin_or_only_the_municipality(db: AsyncSession, make: Make) -> None:
    madrid = await town(db, make, MADRID)
    ad = await make.listing(None, location_scope="local", location_id=madrid.id, geog=geog(NEAR_MADRID))
    for source, seen in ((UNKNOWN, MADRID), (TOWN, MADRID), (PIN, NEAR_MADRID)):
        ad.point_source = source
        await db.flush()
        assert same(await public_point(db, ad), seen)


async def test_another_town_or_a_dropped_pin_goes_back_to_the_town_point(
    db: AsyncSession, make: Make
) -> None:
    madrid, toledo = await town(db, make, MADRID), await town(db, make, TOLEDO)
    ad: Listing = await make.listing(
        None, location_scope="local", location_id=madrid.id, geog=geog(NEAR_MADRID)
    )
    ad.point_source = PIN

    moved = await place(db, listing=ad, chosen=toledo, municipality=toledo, change=KEEP)
    assert moved.source == TOWN
    assert same(coords(moved.geog), TOLEDO)

    dropped = await place(db, listing=ad, chosen=madrid, municipality=madrid, change=DROP)
    assert dropped.source == TOWN
    assert same(coords(dropped.geog), MADRID)


async def test_an_ad_for_all_of_spain_has_no_point(db: AsyncSession) -> None:
    placed = await place(db, listing=None, chosen=None, municipality=None, change=KEEP)
    assert placed.geog is None
