"""Deleting an account takes everything the person had on show off the site."""

from sqlalchemy import select

from app.models import Resume, SavedSearch
from app.services import accounts


async def delete(api, login, user) -> None:
    response = await api.delete("/v1/account/me", headers=await login.headers(user))
    assert response.status_code == 204


async def test_ads_firm_cv_and_alerts_go_down_with_the_account(api, db, login, make):
    user = await login.user()
    live, waiting, sold = (
        await make.listing(user, status="active"),
        await make.listing(user, status="pending"),
        await make.listing(user, status="closed"),
    )
    firm = await make.company(user)
    db.add(Resume(user_id=user.id, title="Driver CE"))
    db.add(SavedSearch(user_id=user.id, title="Vans in Madrid"))
    await db.flush()

    await delete(api, login, user)

    for row in (live, waiting, sold, firm):
        await db.refresh(row)
    assert (live.status, waiting.status, sold.status) == ("paused", "paused", "closed")
    assert firm.status == "hidden"
    assert (await db.scalar(select(Resume).where(Resume.user_id == user.id))).is_public is False
    assert (await db.scalar(select(SavedSearch).where(SavedSearch.user_id == user.id))).notify is False
    assert (await api.get(f"/v1/contact/{live.id}")).status_code == 404
    assert (await api.get(f"/v1/companies/{firm.slug}")).status_code == 404


async def test_somebody_else_keeps_everything(api, db, login, make):
    leaving, staying = await login.user(), await login.user()
    theirs = await make.listing(staying)
    await delete(api, login, leaving)
    await db.refresh(theirs)
    assert theirs.status == "active"


async def test_the_same_email_later_opens_a_new_empty_account(api, db, login):
    user = await login.user()
    email = user.email
    await delete(api, login, user)
    again = await accounts.get_or_create(db, email=email)
    assert again.id != user.id and again.is_active


async def test_staff_cannot_delete_their_account_here(api, login):
    from app.models import UserRole

    manager = await login.user(UserRole.MANAGER)
    assert (await api.delete("/v1/account/me", headers=await login.headers(manager))).status_code == 403


async def test_finished_ads_of_a_gone_owner_are_not_shown_by_link_either(api, login, make):
    # the page of a sold or expired ad stays up for visitors normally; not once the owner left
    user = await login.user()
    sold = await make.listing(user, status="closed")
    await delete(api, login, user)
    assert (await api.get(f"/v1/listings/{sold.id}")).status_code == 404
    assert (await api.get(f"/v1/listings/{sold.id}/state")).json() == {"state": "missing"}
    assert (await api.get(f"/v1/listings/cards?ids={sold.id}&with_closed=true")).json() == []


async def test_the_address_of_a_gone_owners_ad_no_longer_resolves(api, db, login, make):
    from app.models import ListingTranslation, Section
    from app.seo.paths import listing_path

    user = await login.user()
    sold = await make.listing(user, status="closed")
    db.add(ListingTranslation(listing_id=sold.id, lang="es", title="Van", description="A van", slug="van"))
    await db.flush()
    section = await db.get(Section, sold.section_id)
    path = listing_path(section.slug["es"], "es", "van", sold.id, section.key)

    def resolved():
        return api.get("/v1/resolve", params={"lang": "es", "path": path})

    assert (await resolved()).json()["type"] == "listing"
    await delete(api, login, user)
    assert (await resolved()).json()["type"] == "not_found"
