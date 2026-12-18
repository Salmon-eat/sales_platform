"""Newsletter campaigns: only to people who said yes, in the campaign's language, with a way out."""

from sqlalchemy import select

from app.models import Email
from app.models.enums import UserRole
from app.services import mail, marketing, outbox, payments

DRAFT = {
    "lang": "es",
    "subject": "Novedades de diciembre",
    "title": "Hola",
    "body": "Primer párrafo.\n\nSegundo párrafo.",
    "button_label": "Ver",
    "button_url": "/es",
}


async def _subscriber(login, lang: str = "es", **fields):
    user = await login.user(**fields)
    user.lang, user.marketing = lang, "on"
    return user


async def test_a_campaign_goes_only_to_subscribers_in_its_language_with_a_way_out(
    api, db, login, monkeypatch
) -> None:
    yes = await _subscriber(login)
    await _subscriber(login, lang="uk")  # another language
    await login.user()  # never said yes
    blocked = await _subscriber(login)
    blocked.is_active = False
    leaving = await _subscriber(login)
    await db.flush()
    admin = await login.headers(await login.user(UserRole.ADMIN))

    created = (await api.post("/v1/admin/campaigns", json=DRAFT, headers=admin)).json()
    card = (await api.get(f"/v1/admin/campaigns/{created['id']}/preview", headers=admin)).json()
    assert card["audience"] == 2

    version = {"version": card["version"]}
    sent = (await api.post(f"/v1/admin/campaigns/{created['id']}/send", json=version, headers=admin)).json()
    assert (sent["status"], sent["recipients"]) == ("sent", 2)
    rows = list(await db.scalars(select(Email).where(Email.kind == "campaign").order_by(Email.user_id)))
    assert [(row.user_id, row.sender) for row in rows] == [(yes.id, "info"), (leaving.id, "info")]

    # leaves before the worker comes: gets nothing
    await marketing.withdraw_uncommitted(db, leaving, source="account", ip=None)
    got: list = []

    async def fake_send(to, letter, sender="noreply", key=None):
        got.append((to, letter, sender))
        return None

    monkeypatch.setattr(mail, "try_send", fake_send)
    assert await outbox.send_due(db) == 1
    [(to, letter, sender)] = got
    assert (to, sender, letter.subject) == (yes.email, "info", "Novedades de diciembre")
    assert "Segundo párrafo." in letter.text and "Darse de baja" in letter.text
    assert letter.one_click is not None and "/v1/newsletter/unsubscribe?t=unsubscribe." in letter.one_click
    statuses = {
        row.user_id: row.status for row in await db.scalars(select(Email).where(Email.kind == "campaign"))
    }
    assert statuses == {yes.id: "sent", leaving.id: "skipped"}


async def test_a_sent_campaign_can_no_longer_change_or_go_again(api, login) -> None:
    admin = await login.headers(await login.user(UserRole.ADMIN))
    campaign = (await api.post("/v1/admin/campaigns", json=DRAFT, headers=admin)).json()
    url = f"/v1/admin/campaigns/{campaign['id']}"
    version = {"version": campaign["updated_at"]}
    assert (await api.post(f"{url}/send", json=version, headers=admin)).status_code == 200

    assert (await api.post(f"{url}/send", json=version, headers=admin)).status_code == 409
    assert (await api.put(url, json=DRAFT, headers=admin)).status_code == 409
    assert (await api.delete(url, headers=admin)).status_code == 409


async def test_a_draft_is_edited_tried_on_oneself_and_deleted(api, login, letters) -> None:
    me = await login.user(UserRole.ADMIN)
    admin = await login.headers(me)
    campaign = (await api.post("/v1/admin/campaigns", json=DRAFT, headers=admin)).json()
    url = f"/v1/admin/campaigns/{campaign['id']}"

    edited = await api.put(url, json={**DRAFT, "subject": "Otra cosa", "button_label": ""}, headers=admin)
    assert (edited.json()["subject"], edited.json()["button_label"]) == ("Otra cosa", None)
    preview = (await api.get(f"{url}/preview", headers=admin)).json()
    assert preview["subject"] == "Otra cosa" and "Darse de baja" in preview["html"]
    # the version to send with is the one this preview shows
    assert preview["version"] == edited.json()["updated_at"]
    assert (preview["lang"], preview["audience"]) == ("es", 0)

    assert (await api.post(f"{url}/test", headers=admin)).json() == {"sent_to": me.email}
    assert [(to, subject) for to, subject, _ in letters] == [(me.email, "Otra cosa")]
    assert (await api.delete(url, headers=admin)).status_code == 204
    assert (await api.get(url, headers=admin)).status_code == 404


async def test_the_button_goes_only_to_the_site_or_an_https_address(api, login) -> None:
    admin = await login.headers(await login.user(UserRole.ADMIN))
    for url in ("javascript:alert(1)", "http://example.com", "//evil.example", "mailto:a@b.c"):
        answer = await api.post("/v1/admin/campaigns", json={**DRAFT, "button_url": url}, headers=admin)
        assert answer.status_code == 422, url
    ok = await api.post(
        "/v1/admin/campaigns", json={**DRAFT, "button_url": "https://citobazar.com/es"}, headers=admin
    )
    assert ok.status_code == 201


async def test_managers_do_not_send_campaigns(api, login) -> None:
    manager = await login.headers(await login.user(UserRole.MANAGER))
    assert (await api.get("/v1/admin/campaigns", headers=manager)).status_code == 403
    assert (await api.post("/v1/admin/campaigns", json=DRAFT, headers=manager)).status_code == 403


async def test_a_draft_changed_after_the_preview_is_not_sent(api, login) -> None:
    admin = await login.headers(await login.user(UserRole.ADMIN))
    seen = (await api.post("/v1/admin/campaigns", json=DRAFT, headers=admin)).json()
    url = f"/v1/admin/campaigns/{seen['id']}"
    # another admin changes the language in between
    await api.put(url, json={**DRAFT, "lang": "uk"}, headers=admin)

    stale = await api.post(f"{url}/send", json={"version": seen["updated_at"]}, headers=admin)
    assert (stale.status_code, stale.json()["detail"]) == (409, "changed")
    assert (await api.get(url, headers=admin)).json()["status"] == "draft"


async def test_letters_about_events_go_before_a_waiting_campaign(db, login, make, letters) -> None:
    reader = await _subscriber(login)
    buyer = await login.user()
    await db.flush()
    await outbox.queue(db, "campaign", reader, {"subject": "News", "title": "News", "body": "Hi"})
    order = await make.order(buyer, await make.listing(buyer))
    await payments.mark_paid(db, order, "manual")

    await outbox.send_due(db)
    assert [to for to, _, _ in letters] == [buyer.email, reader.email]
