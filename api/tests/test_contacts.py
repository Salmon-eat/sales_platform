"""A seller's or a firm's contacts are handed out only while the account behind them still works."""

from datetime import UTC, datetime

import pytest

from app.services.reports import block_user


async def test_an_active_ad_gives_its_contacts(api, login, make):
    listing = await make.listing(await login.user())
    response = await api.get(f"/v1/contact/{listing.id}")
    assert response.status_code == 200
    assert response.json()["phone"] == "+34600000000"


async def test_a_blocked_owner_gives_no_contacts_even_by_id(api, db, login, make):
    owner = await login.user()
    listing = await make.listing(owner)
    await block_user(db, owner.id, "spam")
    await db.flush()
    assert (await api.get(f"/v1/contact/{listing.id}")).status_code == 404


async def test_an_owner_blocked_by_hand_gives_no_contacts_even_if_the_ad_is_still_active(api, login, make):
    # the ad was not taken down with the account (an older block, a slip): the rule still holds
    owner = await login.user(is_active=False)
    listing = await make.listing(owner, status="active")
    assert (await api.get(f"/v1/contact/{listing.id}")).status_code == 404


async def test_a_deleted_account_gives_no_contacts(api, login, make):
    owner = await login.user(deleted_at=datetime.now(UTC))
    listing = await make.listing(owner)
    assert (await api.get(f"/v1/contact/{listing.id}")).status_code == 404


async def test_a_team_ad_without_an_owner_still_gives_its_contacts(api, make):
    listing = await make.listing(None)
    assert (await api.get(f"/v1/contact/{listing.id}")).status_code == 200


@pytest.mark.parametrize("status", ["draft", "pending", "rejected", "expired", "closed"])
async def test_an_ad_that_is_not_live_gives_no_contacts(api, login, make, status):
    listing = await make.listing(await login.user(), status=status)
    assert (await api.get(f"/v1/contact/{listing.id}")).status_code == 404


async def test_a_firm_is_public_while_its_owner_account_works(api, login, make):
    firm = await make.company(await login.user())
    assert (await api.get(f"/v1/companies/{firm.slug}/contact")).status_code == 200
    slugs = [item["slug"] for item in (await api.get("/v1/companies")).json()["items"]]
    assert firm.slug in slugs


@pytest.mark.parametrize("owner_fields", [{"is_active": False}, {"deleted_at": datetime.now(UTC)}])
async def test_a_firm_of_a_blocked_or_deleted_owner_disappears(api, login, make, owner_fields):
    firm = await make.company(await login.user(**owner_fields))
    assert (await api.get(f"/v1/companies/{firm.slug}")).status_code == 404
    assert (await api.get(f"/v1/companies/{firm.slug}/contact")).status_code == 404
    slugs = [item["slug"] for item in (await api.get("/v1/companies")).json()["items"]]
    assert firm.slug not in slugs


async def test_a_firm_not_approved_yet_gives_no_contacts(api, login, make):
    firm = await make.company(await login.user(), status="pending")
    assert (await api.get(f"/v1/companies/{firm.slug}/contact")).status_code == 404
