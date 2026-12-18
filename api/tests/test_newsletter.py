"""The newsletter consent: nobody is subscribed without asking and following the letter's link, leaving
always works, and every step stays in a log nobody can rewrite."""

import time

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.core.redis import get_redis
from app.main import app
from app.models import MarketingConsent, User
from app.services import mail, marketing
from tests.test_accounts import FakeRedis


@pytest.fixture
def letters(monkeypatch):
    sent: list[tuple[str, str, str]] = []

    async def fake_send(to, subject, body):
        sent.append((to, subject, body))
        return True

    monkeypatch.setattr(mail, "send", fake_send)
    return sent


def link_token(letter: tuple[str, str, str], action: str) -> str:
    return letter[2].split(f"?{action}=")[1].split()[0]


async def steps(db, user: User) -> list[tuple[str, str]]:
    rows = await db.scalars(
        select(MarketingConsent).where(MarketingConsent.user_id == user.id).order_by(MarketingConsent.id)
    )
    return [(r.event, r.source) for r in rows]


def test_a_token_is_only_good_for_its_purpose_and_unchanged():
    token = marketing.make_token("confirm", 7)
    assert marketing.read_token(token, "confirm", 60)[0] == 7
    assert marketing.read_token(token, "unsubscribe", None) is None
    tampered = token.replace("confirm.7.", "confirm.8.")
    assert marketing.read_token(tampered, "confirm", 60) is None
    assert marketing.read_token("confirm.7.1.x", "confirm", None) is None
    # a signature outside the token alphabet is a plain "no", not a server error
    assert marketing.read_token("confirm.7.1.é", "confirm", None) is None
    old = marketing.make_token("confirm", 7, issued=int(time.time() - 3600) * 1000)
    assert marketing.read_token(old, "confirm", 60) is None
    assert marketing.read_token(old, "confirm", None)[0] == 7


async def test_switching_on_asks_by_letter_and_the_link_subscribes(api, db, login, letters):
    user = await login.user(lang="uk")
    headers = await login.headers(user)
    asked = await api.post("/v1/account/newsletter", json={"on": True}, headers=headers)
    assert asked.json()["marketing"] == "asked"
    [(to, subject, body)] = letters
    assert to == user.email and "Підтвердіть" in subject
    assert "/ua/rozsylka?confirm=" in body
    # asking again at once sends no second letter
    await api.post("/v1/account/newsletter", json={"on": True}, headers=headers)
    assert len(letters) == 1

    done = await api.post("/v1/newsletter/confirm", params={"t": link_token(letters[0], "confirm")})
    assert done.json() == {"done": True}
    assert (await api.get("/v1/account/me", headers=headers)).json()["marketing"] == "on"
    assert await steps(db, user) == [("asked", "account"), ("confirmed", "email_link")]
    [row] = (await db.scalars(select(MarketingConsent).where(MarketingConsent.event == "asked"))).all()
    assert (row.email, row.text_version, row.lang) == (user.email, marketing.TEXT_VERSION, "uk")


async def test_an_old_letter_confirms_nothing_after_leaving_or_asking_again(api, db, login, letters):
    user = await login.user()
    headers = await login.headers(user)
    await api.post("/v1/account/newsletter", json={"on": True}, headers=headers)
    first = link_token(letters[0], "confirm")
    await api.post("/v1/account/newsletter", json={"on": False}, headers=headers)
    refused = await api.post("/v1/newsletter/confirm", params={"t": first})
    assert refused.json() == {"done": False}
    assert (await db.get(User, user.id)).marketing == "off"
    # a later ask: its own letter works, the first one still does not
    await api.post("/v1/account/newsletter", json={"on": True}, headers=headers)
    assert (await api.post("/v1/newsletter/confirm", params={"t": first})).json() == {"done": False}
    second = link_token(letters[-1], "confirm")
    assert (await api.post("/v1/newsletter/confirm", params={"t": second})).json() == {"done": True}


async def test_the_leave_link_works_without_signing_in(api, db, login, letters):
    user = await login.user(marketing="on")
    url = marketing.unsubscribe_url(user)
    assert "?unsubscribe=" in url
    token = url.split("?unsubscribe=")[1]
    # mail apps post "List-Unsubscribe=One-Click" as a form: the body is not needed
    one_click = {"List-Unsubscribe": "One-Click"}
    left = await api.post("/v1/newsletter/unsubscribe", params={"t": token}, data=one_click)
    assert left.json() == {"done": True}
    assert (await db.get(User, user.id)).marketing == "off"
    assert await steps(db, user) == [("withdrawn", "email_link")]
    bad = await api.post("/v1/newsletter/unsubscribe", params={"t": token[:-2] + "xx"})
    assert bad.json() == {"done": False}


async def test_the_sign_in_box_asks_and_an_unticked_one_does_not(api, db, letters):
    # the sign-in code needs a Redis with hashes and lifetimes
    codes = FakeRedis()
    app.dependency_overrides[get_redis] = lambda: codes

    async def sign_in(email: str, newsletter: bool) -> User:
        await api.post("/v1/account/code", json={"email": email, "lang": "es"})
        code = "".join(ch for ch in letters[-1][2] if ch.isdigit())[:6]
        signed = await api.post(
            "/v1/account/session", json={"email": email, "code": code, "newsletter": newsletter}
        )
        assert signed.status_code == 200, signed.text
        return await db.scalar(select(User).where(User.email == email))

    quiet = await sign_in("quiet@example.com", False)
    assert quiet.marketing == "off" and await steps(db, quiet) == []
    keen = await sign_in("keen@example.com", True)
    assert keen.marketing == "asked"
    assert await steps(db, keen) == [("asked", "sign_in")]
    assert "?confirm=" in letters[-1][2]


async def test_deleting_the_account_ends_the_subscription(api, db, login, letters):
    user = await login.user(marketing="on")
    deleted = await api.delete("/v1/account/me", headers=await login.headers(user))
    assert deleted.status_code == 204
    gone = await db.get(User, user.id)
    assert (gone.marketing, gone.is_active) == ("off", False)
    assert await steps(db, user) == [("withdrawn", "account_deleted")]
    # a switched-off account is never asked again, whatever arrives late
    assert await marketing.ask(db, gone, source="account", ip=None) is False
    assert letters == [] and gone.marketing == "off"


async def test_the_log_cannot_be_rewritten_or_emptied(db, login):
    user = await login.user()
    db.add(MarketingConsent(user_id=user.id, event="asked", source="account", text_version="v", lang="es"))
    await db.flush()
    for change in ("UPDATE marketing_consents SET event = 'confirmed'", "DELETE FROM marketing_consents"):
        with pytest.raises(DBAPIError, match="append-only"):
            async with db.begin_nested():
                await db.execute(text(change))
    assert await steps(db, user) == [("asked", "account")]


async def test_a_letter_that_did_not_go_out_records_nothing(api, db, login, monkeypatch):
    async def broken(to, subject, body):
        return False

    monkeypatch.setattr(mail, "send", broken)
    user = await login.user()
    answer = await api.post("/v1/account/newsletter", json={"on": True}, headers=await login.headers(user))
    assert (answer.status_code, answer.json()["detail"]) == (503, "mail_failed")
    assert (await db.get(User, user.id)).marketing == "off"
    assert await steps(db, user) == []


async def test_the_confirmation_proves_the_text_of_its_ask(api, db, login, letters, monkeypatch):
    user = await login.user(lang="uk")
    await api.post("/v1/account/newsletter", json={"on": True}, headers=await login.headers(user))
    # the wording changes and the person switches language before following the link
    monkeypatch.setattr(marketing, "TEXT_VERSION", "2027-01-01")
    user.lang = "es"
    await db.flush()
    await api.post("/v1/newsletter/confirm", params={"t": link_token(letters[0], "confirm")})
    confirmed = await db.scalar(select(MarketingConsent).where(MarketingConsent.event == "confirmed"))
    assert (confirmed.text_version, confirmed.lang) == ("2026-12-18", "uk")


async def test_a_bad_token_on_the_public_address_is_a_no(api):
    accented = "confirm.7.1." + "\u00e9" * 6
    answer = await api.post("/v1/newsletter/confirm", params={"t": accented})
    assert (answer.status_code, answer.json()) == (200, {"done": False})
