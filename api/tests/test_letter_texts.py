"""The team's own wording of event letters: saved per kind and language, checked, used by the worker."""

from sqlalchemy import select

from app.models import Email
from app.models.enums import UserRole
from app.services import event_letters, letter_texts, outbox, payments


def test_a_template_may_use_only_the_placeholders_of_its_kind() -> None:
    assert "title" in letter_texts.placeholders("ad_rejected")
    assert letter_texts.problems("ad_rejected", {"subject": "Fix {title}", "note": None}) == []
    assert letter_texts.problems("ad_rejected", {"subject": "Fix {titel}"}) == ["subject: unknown {titel}"]
    assert letter_texts.problems("ad_rejected", {"title": "Fix {title"}) == ["title: braces"]
    # attribute access, positions, conversions and widths could leak data or eat memory in the worker
    for bad in ("{title.__class__}", "{0}", "{title!r}", "{title:>99999}"):
        assert letter_texts.problems("ad_rejected", {"intro": bad}), bad
    assert letter_texts.problems("ad_rejected", {"button": "x" * 101}) == ["button: too_long"]


async def test_staff_change_a_letter_see_it_in_the_preview_and_reset_it(api, login) -> None:
    manager = await login.headers(await login.user(UserRole.MANAGER))
    url = "/v1/admin/letters/ad_rejected/texts"

    saved = await api.put(
        url, params={"lang": "uk"}, json={"subject": "Ой: {title}", "note": ""}, headers=manager
    )
    assert saved.status_code == 204
    texts = (await api.get(url, params={"lang": "uk"}, headers=manager)).json()
    assert texts["fields"]["subject"]["value"] == "Ой: {title}"
    assert texts["fields"]["title"]["value"] is None and texts["fields"]["title"]["default"]
    assert texts["edited"] == ["uk"]
    preview = (await api.get("/v1/admin/letters/ad_rejected", params={"lang": "uk"}, headers=manager)).json()
    assert preview["subject"].startswith("Ой: ")
    # another language keeps ours
    other = (await api.get("/v1/admin/letters/ad_rejected", params={"lang": "es"}, headers=manager)).json()
    assert not other["subject"].startswith("Ой")

    assert (await api.delete(url, params={"lang": "uk"}, headers=manager)).status_code == 204
    assert (await api.get(url, params={"lang": "uk"}, headers=manager)).json()["edited"] == []


async def test_a_broken_template_is_refused_and_plain_letters_are_not_editable(api, login) -> None:
    admin = await login.headers(await login.user(UserRole.ADMIN))
    broken = await api.put(
        "/v1/admin/letters/ad_rejected/texts", params={"lang": "es"}, json={"title": "{nope}"}, headers=admin
    )
    assert broken.status_code == 422
    assert broken.json()["detail"] == {"problems": ["title: unknown {nope}"]}
    code = await api.get("/v1/admin/letters/code/texts", params={"lang": "es"}, headers=admin)
    assert code.status_code == 404


async def test_moderators_do_not_edit_letters(api, login) -> None:
    moderator = await login.headers(await login.user(UserRole.MODERATOR))
    answer = await api.put(
        "/v1/admin/letters/ad_rejected/texts", params={"lang": "es"}, json={"title": "x"}, headers=moderator
    )
    assert answer.status_code == 403


async def test_the_worker_sends_the_teams_wording(db, make, login, letters) -> None:
    staff = await login.user(UserRole.MANAGER)
    buyer = await login.user()
    buyer.lang = "uk"
    await letter_texts.save(db, "payment_ok", "uk", {"subject": "Дякуємо за {product}!"}, staff)
    order = await make.order(buyer, await make.listing(buyer))
    await payments.mark_paid(db, order, "manual")

    assert await outbox.send_due(db) == 1
    [(_, subject, _)] = letters
    assert subject.startswith("Дякуємо за ") and "{" not in subject
    row = await db.scalar(select(Email).where(Email.kind == "payment_ok"))
    assert row is not None and row.subject == subject


def test_the_status_line_of_a_published_ad_takes_variables_too() -> None:
    letter = event_letters.ad_published("es", {"title": "Sofá"}, {"note": "Listo: {title}"})
    assert letter.items[0].meta == "✓ Listo: Sofá"
