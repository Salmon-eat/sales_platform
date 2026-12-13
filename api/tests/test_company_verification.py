"""Professional publishing only with a valid check of the firm (master spec 1.2, 12.5): an approved
page alone does not make its owner's ads a business's; the team checks the papers, and can take the
check back, which ends it at once. Verification and PRO are separate: nothing here is paid."""

from sqlalchemy import select

from app.models import UserRole
from app.models.audit import AuditEntry


async def _professional(api, listing_id: int) -> bool:
    cards = (await api.get(f"/v1/listings/cards?ids={listing_id}")).json()
    return cards[0]["professional"]


async def test_the_badge_follows_the_check_not_the_page(api, db, login, make) -> None:
    owner = await login.user()
    firm = await make.company(owner)
    ad = await make.listing(owner)
    await db.flush()
    staff = await login.headers(await login.user(UserRole.MANAGER))

    assert not await _professional(api, ad.id), "an approved but unchecked firm is not yet a business"

    checked = await api.post(f"/v1/admin/companies/{firm.id}/verify", headers=staff)
    assert checked.status_code == 204, checked.text
    assert await _professional(api, ad.id)

    await api.post(f"/v1/admin/companies/{firm.id}/unverify", headers=staff)
    assert not await _professional(api, ad.id), "a check taken back ends the badge at once"
    await db.refresh(firm)
    assert firm.verified_at is None
    assert firm.moderated_by is None, "the page's moderator is not rewritten by the check"


async def test_the_team_lists_firms_by_their_check(api, login, make) -> None:
    checked = await make.company(await login.user(), is_verified=True)
    unchecked = await make.company(await login.user(), status="pending")
    await make.company(await login.user(), status="draft")
    staff = await login.headers(await login.user(UserRole.MANAGER))

    every = (await api.get("/v1/admin/companies", headers=staff)).json()
    assert {checked.id, unchecked.id} <= {f["id"] for f in every["items"]}
    assert every["total"] == len(every["items"]) and every["pages"] == 1
    only_checked = (await api.get("/v1/admin/companies?verified=true", headers=staff)).json()
    assert {f["id"] for f in only_checked["items"]} == {checked.id}


async def test_only_staff_verify(api, login, make) -> None:
    owner = await login.user()
    firm = await make.company(owner)
    headers = await login.headers(owner)
    response = await api.post(f"/v1/admin/companies/{firm.id}/verify", headers=headers)
    assert response.status_code == 403


async def test_the_journal_tells_verifying_from_taking_back(api, db, login, make) -> None:
    firm = await make.company(await login.user())
    staff = await login.headers(await login.user(UserRole.MANAGER))
    await api.post(f"/v1/admin/companies/{firm.id}/verify", headers=staff)
    await api.post(f"/v1/admin/companies/{firm.id}/unverify", headers=staff)
    routes = (
        await db.scalars(
            select(AuditEntry.route).where(AuditEntry.area == "companies").order_by(AuditEntry.id)
        )
    ).all()
    assert routes[-2:] == ["/admin/companies/{company_id}/verify", "/admin/companies/{company_id}/unverify"]


async def test_a_page_past_the_end_shows_the_last_one(api, login, make, monkeypatch) -> None:
    monkeypatch.setattr("app.services.companies.FIRMS_PER_PAGE", 1)
    first = await make.company(await login.user())
    second = await make.company(await login.user())
    staff = await login.headers(await login.user(UserRole.MANAGER))
    got = (await api.get("/v1/admin/companies?page=9", headers=staff)).json()
    assert got["page"] == got["pages"] >= 2
    assert len(got["items"]) == 1 and got["items"][0]["id"] in {first.id, second.id}
