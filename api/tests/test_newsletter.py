"""The newsletter consent: nobody is subscribed without saying yes, yes takes effect at once (no
confirming letter), leaving always works, and every step stays in a log nobody can rewrite."""

import time

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.core.redis import get_redis
from app.main import app
from app.models import MarketingConsent, User
from app.services import marketing
from tests.test_accounts import FakeRedis


async def steps(db, user: User) -> list[tuple[str, str]]:
    rows = await db.scalars(
        select(MarketingConsent).where(MarketingConsent.user_id == user.id).order_by(MarketingConsent.id)
    )
    return [(r.event, r.source) for r in rows]


def test_a_token_is_only_good_for_its_purpose_and_unchanged():
    token = marketing.make_token("unsubscribe", 7)
    assert marketing.read_token(token, "unsubscribe", 60)[0] == 7
    assert marketing.read_token(token, "other", None) is None
    tampered = token.replace("unsubscribe.7.", "unsubscribe.8.")
    assert marketing.read_token(tampered, "unsubscribe", 60) is None
    assert marketing.read_token("unsubscribe.7.1.x", "unsubscribe", None) is None
    # a signature outside the token alphabet is a plain "no", not a server error
    assert marketing.read_token("unsubscribe.7.1.é", "unsubscribe", None) is None
    old = marketing.make_token("unsubscribe", 7, issued=int(time.time() - 3600) * 1000)
    assert marketing.read_token(old, "unsubscribe", 60) is None
    assert marketing.read_token(old, "unsubscribe", None)[0] == 7


async def test_the_switch_subscribes_at_once_and_leaves_at_once(api, db, login, letters):
    user = await login.user(lang="uk")
    headers = await login.headers(user)
    on = await api.post("/v1/account/newsletter", json={"on": True}, headers=headers)
    assert on.json()["marketing"] == "on"
    # no confirming letter: the address is proven by the sign-in
    assert letters == []
    # switching on twice logs once
    await api.post("/v1/account/newsletter", json={"on": True}, headers=headers)
    off = await api.post("/v1/account/newsletter", json={"on": False}, headers=headers)
    assert off.json()["marketing"] == "off"
    assert await steps(db, user) == [("subscribed", "account"), ("withdrawn", "account")]


async def test_the_log_keeps_the_wording_language_and_address(api, db, login):
    user = await login.user(lang="uk")
    await api.post("/v1/account/newsletter", json={"on": True}, headers=await login.headers(user))
    row = await db.scalar(select(MarketingConsent).where(MarketingConsent.user_id == user.id))
    assert (row.event, row.email, row.text_version, row.lang) == (
        "subscribed",
        user.email,
        marketing.TEXT_VERSION,
        "uk",
    )


async def test_the_log_names_the_language_of_the_page_not_of_the_profile(api, db, login):
    user = await login.user(lang="es")
    headers = await login.headers(user)
    await api.post("/v1/account/newsletter", json={"on": True, "lang": "uk"}, headers=headers)
    row = await db.scalar(select(MarketingConsent).where(MarketingConsent.user_id == user.id))
    assert row.lang == "uk"


async def test_the_leave_link_works_without_signing_in(api, db, login):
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


async def test_the_registration_box_subscribes_and_an_unticked_one_does_not(api, db, letters):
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
    assert keen.marketing == "on"
    assert await steps(db, keen) == [("subscribed", "sign_in")]
    # only the two sign-in codes went out
    assert len(letters) == 2


async def test_deleting_the_account_ends_the_subscription(api, db, login):
    user = await login.user(marketing="on")
    deleted = await api.delete("/v1/account/me", headers=await login.headers(user))
    assert deleted.status_code == 204
    gone = await db.get(User, user.id)
    assert (gone.marketing, gone.is_active) == ("off", False)
    assert await steps(db, user) == [("withdrawn", "account_deleted")]
    # a switched-off account is never subscribed again, whatever arrives late
    await marketing.subscribe(db, gone, source="account", ip=None)
    assert gone.marketing == "off"
    assert await steps(db, user) == [("withdrawn", "account_deleted")]


async def test_the_log_cannot_be_rewritten_or_emptied(db, login):
    user = await login.user()
    db.add(
        MarketingConsent(user_id=user.id, event="subscribed", source="account", text_version="v", lang="es")
    )
    await db.flush()
    for change in ("UPDATE marketing_consents SET event = 'withdrawn'", "DELETE FROM marketing_consents"):
        with pytest.raises(DBAPIError, match="append-only"):
            async with db.begin_nested():
                await db.execute(text(change))
    assert await steps(db, user) == [("subscribed", "account")]


async def test_a_bad_token_on_the_public_address_is_a_no(api):
    accented = "unsubscribe.7.1." + "\u00e9" * 6
    answer = await api.post("/v1/newsletter/unsubscribe", params={"t": accented})
    assert (answer.status_code, answer.json()) == (200, {"done": False})
