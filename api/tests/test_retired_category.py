"""A retired kind (the drivers' categories left over from the client's 36 specialities) takes no new ads,
but the ads already in it keep working: they can still be edited and found."""

from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Listing
from app.schemas.my import MyListingIn
from app.search.understanding import CategoryEntry, _best_category
from app.services import my_listings
from app.services.listings import refuse_retired_kind
from tests.factories import Make


def ad(category_id: int, town_id: int) -> MyListingIn:
    return MyListingIn(
        category_id=category_id,
        location_id=town_id,
        lang="es",
        title="Conductor para ruta nacional",
        description="Buscamos conductor con experiencia para ruta nacional.",
    )


async def test_a_retired_kind_takes_no_new_ads(db: AsyncSession, make: Make, login) -> None:
    owner = await login.user()
    retired = await make.category()
    retired.open_for_posts = False
    town = await make.town(40.4, -3.7)

    with pytest.raises(HTTPException) as refused:
        await my_listings.save(db, owner, ad(retired.id, town.id))
    assert refused.value.status_code == 422
    assert "category_closed" in str(refused.value.detail)


async def test_an_old_ad_in_a_retired_kind_can_still_be_edited(db: AsyncSession, make: Make, login) -> None:
    owner = await login.user()
    town = await make.town(40.4, -3.7)
    made: Listing = await make.listing(owner, status="draft", location_id=town.id, location_scope="local")
    retired = await make.category()  # the factory's ads all sit in this one category
    retired.open_for_posts = False

    old = await my_listings.get_own(db, owner, made.id)
    saved = await my_listings.save(db, owner, ad(retired.id, town.id), old)
    assert saved.category_id == retired.id


def test_a_word_two_kinds_share_goes_to_the_open_one() -> None:
    def entry(id_: int, is_name: bool, open_for_posts: bool) -> CategoryEntry:
        return CategoryEntry(id_, 1, "empleo", 10, {}, {}, is_name=is_name, open_for_posts=open_for_posts)

    old_taxi = entry(1, is_name=True, open_for_posts=False)  # "taxi driver" is the old kind's own name
    taxi_vtc = entry(2, is_name=False, open_for_posts=True)  # and a search word of "Taxi y VTC"
    assert _best_category([old_taxi, taxi_vtc], "empleo") == taxi_vtc
    assert _best_category([old_taxi], "empleo") == old_taxi  # alone, its old page still answers


def test_the_team_cannot_post_into_a_retired_kind_either() -> None:
    retired = SimpleNamespace(id=7, open_for_posts=False)
    with pytest.raises(HTTPException):
        refuse_retired_kind(retired, None)  # type: ignore[arg-type]
    with pytest.raises(HTTPException):
        refuse_retired_kind(retired, SimpleNamespace(category_id=8))  # type: ignore[arg-type]
    refuse_retired_kind(retired, SimpleNamespace(category_id=7))  # type: ignore[arg-type]
