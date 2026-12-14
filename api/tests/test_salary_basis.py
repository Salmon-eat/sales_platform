"""Owner's decision of 2026-12-14 (Q5): a vacancy's salary always says gross or net, and a driver can be
paid per trip; a per-trip pay is never turned into a made-up monthly figure."""

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Section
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
