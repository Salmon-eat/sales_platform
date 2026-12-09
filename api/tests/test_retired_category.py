"""A retired kind (the drivers' categories left over from the client's 36 specialities) takes no new ads,
but the ads already in it keep working: they can still be edited and found."""

import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Listing
from app.schemas.my import MyListingIn
from app.services import my_listings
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
