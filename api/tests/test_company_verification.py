"""Professional publishing only with a valid check of the firm (master spec 1.2, 12.5): an approved
page alone does not make its owner's ads a business's; the team checks the papers, and can take the
check back, which ends it at once. Verification and PRO are separate: nothing here is paid."""

from app.models import UserRole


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

    verify = f"/v1/admin/companies/{firm.id}/verification"
    checked = await api.post(verify, json={"verified": True}, headers=staff)
    assert checked.status_code == 204, checked.text
    assert await _professional(api, ad.id)

    await api.post(verify, json={"verified": False}, headers=staff)
    assert not await _professional(api, ad.id), "a check taken back ends the badge at once"
    await db.refresh(firm)
    assert firm.verified_at is None


async def test_the_team_lists_firms_by_their_check(api, login, make) -> None:
    checked = await make.company(await login.user(), is_verified=True)
    unchecked = await make.company(await login.user(), status="pending")
    await make.company(await login.user(), status="draft")
    staff = await login.headers(await login.user(UserRole.MANAGER))

    every = {f["id"] for f in (await api.get("/v1/admin/companies", headers=staff)).json()}
    assert {checked.id, unchecked.id} <= every
    only_checked = (await api.get("/v1/admin/companies?verified=true", headers=staff)).json()
    assert {f["id"] for f in only_checked} == {checked.id}


async def test_only_staff_verify(api, login, make) -> None:
    owner = await login.user()
    firm = await make.company(owner)
    headers = await login.headers(owner)
    verify = f"/v1/admin/companies/{firm.id}/verification"
    response = await api.post(verify, json={"verified": True}, headers=headers)
    assert response.status_code == 403
