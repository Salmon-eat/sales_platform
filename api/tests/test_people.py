"""The admin finds a site visitor and opens their card: ads, reports about them, their firm."""

from app.models import ListingReport, UserRole


async def test_an_admin_finds_a_visitor_by_part_of_the_email_and_never_sees_the_team(api, login):
    ana = await login.user(email="ana.garcia@example.com", name="Ana")
    await login.user(UserRole.MANAGER, email="ana.manager@example.com")
    admin = await login.headers(await login.user(UserRole.ADMIN))

    found = (await api.get("/v1/admin/people", params={"q": "ana."}, headers=admin)).json()
    assert [person["id"] for person in found["items"]] == [ana.id]
    by_id = (await api.get("/v1/admin/people", params={"q": str(ana.id)}, headers=admin)).json()
    assert [person["id"] for person in by_id["items"]] == [ana.id]


async def test_the_card_shows_the_ads_the_reports_about_them_and_the_firm(api, db, login, make):
    seller = await login.user()
    ad = await make.listing(seller)
    await make.company(seller)
    db.add(ListingReport(listing_id=ad.id, reason="fraud"))
    await db.flush()
    admin = await login.headers(await login.user(UserRole.ADMIN))

    card = (await api.get(f"/v1/admin/people/{seller.id}", headers=admin)).json()
    assert (card["ads"], card["reports_against"]) == (1, 1)
    assert [row["id"] for row in card["listings"]] == [ad.id]
    assert [(row["listing_id"], row["reason"]) for row in card["reports"]] == [(ad.id, "fraud")]
    assert card["company"] is not None


async def test_a_blocked_visitor_shows_under_blocked_with_the_reason(api, login):
    person = await login.user()
    admin = await login.headers(await login.user(UserRole.ADMIN))
    blocked = await api.post(
        f"/v1/admin/reports/users/{person.id}/block", json={"reason": "spam in chats"}, headers=admin
    )
    assert blocked.status_code == 204

    found = (await api.get("/v1/admin/people", params={"state": "blocked"}, headers=admin)).json()
    assert [(p["id"], p["blocked_reason"]) for p in found["items"]] == [(person.id, "spam in chats")]


async def test_a_team_account_has_no_visitor_card(api, login):
    manager = await login.user(UserRole.MANAGER)
    admin = await login.headers(await login.user(UserRole.ADMIN))
    assert (await api.get(f"/v1/admin/people/{manager.id}", headers=admin)).status_code == 404
