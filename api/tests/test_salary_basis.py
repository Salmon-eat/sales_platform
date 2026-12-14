"""Owner's decision of 2026-12-14 (Q5): a vacancy's salary always says gross or net, and a driver can be
paid per trip; a per-trip pay is never turned into a made-up monthly figure."""

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Section
from app.models.enums import UserRole
from app.services.listings import perform_action
from tests.factories import Make


async def test_a_card_says_gross_or_net_and_per_trip(api, db: AsyncSession, make: Make) -> None:
    driver = await make.profession()
    pay = {"category": driver}
    trip = await make.listing(
        None, **pay, salary_min=120, salary_max=150, salary_period="trip", salary_basis="net"
    )
    monthly = await make.listing(
        None, **pay, salary_min=1800, salary_period="month", salary_basis="gross", salary_monthly_min=1800
    )
    await db.commit()
    section = (await db.get(Section, driver.section_id)).key

    page = (await api.get(f"/v1/listings?lang=es&section={section}")).json()
    pay = {item["id"]: (item["salary_period"], item["salary_basis"]) for item in page["items"]}
    assert pay == {trip.id: ("trip", "net"), monthly.id: ("month", "gross")}

    # "salary from" filters by the monthly figure: a per-trip pay has none, so it is not guessed in
    page = (await api.get(f"/v1/listings?lang=es&section={section}&salary_min=1000")).json()
    assert [item["id"] for item in page["items"]] == [monthly.id]


async def test_gross_or_net_needs_a_salary(db: AsyncSession, make: Make) -> None:
    with pytest.raises(IntegrityError, match="ck_listings_salary_basis_pair"):
        await make.listing(None, salary_basis="gross")


async def test_an_old_draft_states_gross_or_net_before_publishing(db: AsyncSession, make: Make) -> None:
    draft = await make.listing(None, status="draft", salary_min=1500, salary_period="month")
    await db.refresh(draft, ["translations"])
    with pytest.raises(HTTPException) as refused:
        await perform_action(db, draft, "publish", 30)
    assert refused.value.detail == "salary_basis_required"

    draft.salary_basis = "gross"
    published = await perform_action(db, draft, "publish", 30)
    assert published.published_at is not None


@pytest.mark.parametrize(("status", "action"), [("paused", "resume"), ("expired", "extend")])
async def test_an_old_ad_states_gross_or_net_before_it_goes_out_again(
    db: AsyncSession, make: Make, status: str, action: str
) -> None:
    ad = await make.listing(None, status=status, salary_min=1500, salary_period="month")
    await db.refresh(ad, ["translations"])
    with pytest.raises(HTTPException) as refused:
        await perform_action(db, ad, action, 30)
    assert refused.value.detail == "salary_basis_required"
    assert ad.status == status


async def test_per_trip_only_where_the_trade_is_paid_by_trips(db: AsyncSession, make: Make, login) -> None:
    from app.schemas.listing import ListingIn
    from app.services.listings import save_listing

    delivery = await make.profession()
    courier = await make.profession()
    courier.parent_id, courier.pays_per_trip = delivery.id, True
    # the same sector, but the dispatcher makes no trips
    coordinator = await make.profession()
    coordinator.parent_id = delivery.id
    manager = await login.user(role=UserRole.ADMIN)
    await db.commit()

    def job(category_id: int) -> ListingIn:
        return ListingIn(
            category_id=category_id,
            location_scope="spain_wide",
            salary_min=40,
            salary_period="trip",
            salary_basis="net",
            translations=[
                {"lang": "es", "title": "Repartidor", "description": "Reparto por la ciudad, por viaje"}
            ],
        )

    saved = await save_listing(db, manager, job(courier.id))
    assert saved.salary_period == "trip"
    with pytest.raises(HTTPException) as refused:
        await save_listing(db, manager, job(coordinator.id))
    assert refused.value.detail[0]["msg"] == "salary_trip_not_here"


async def test_a_draft_paid_per_trip_goes_out_only_in_a_trade_paid_by_trips(
    db: AsyncSession, make: Make
) -> None:
    # saved before the rule, in a kind that makes no trips
    draft = await make.listing(
        None,
        status="draft",
        category=await make.profession(),
        salary_min=40,
        salary_period="trip",
        salary_basis="net",
    )
    await db.refresh(draft, ["translations"])
    with pytest.raises(HTTPException) as refused:
        await perform_action(db, draft, "publish", 30)
    assert refused.value.detail == "salary_trip_not_here"
