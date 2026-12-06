"""Asking for a sign-in code and reporting an ad are guarded like the other public forms: once the
anti-bot check is switched on, a request without a valid token is refused."""

import pytest

from app.core.config import settings
from app.services import antibot


@pytest.fixture
def check_on(monkeypatch):
    monkeypatch.setattr(settings, "turnstile_secret_key", "test-secret")
    # the provider is never called from tests: a token is valid when it says so
    monkeypatch.setattr(antibot, "_verify", lambda token, ip: token == "human")


@pytest.mark.parametrize("captcha", [None, "bot"])
async def test_no_code_is_sent_without_a_valid_check(api, check_on, captcha):
    response = await api.post("/v1/account/code", json={"email": "ana@example.com", "captcha": captcha})
    assert (response.status_code, response.json()["detail"]) == (400, "captcha")


@pytest.mark.parametrize("captcha", [None, "bot"])
async def test_no_report_is_taken_without_a_valid_check(api, login, make, check_on, captcha):
    listing = await make.listing(await login.user())
    body = {"listing_id": listing.id, "reason": "spam", "captcha": captcha}
    response = await api.post("/v1/reports", json=body)
    assert (response.status_code, response.json()["detail"]) == (400, "captcha")


async def test_a_report_with_a_valid_check_is_taken(api, login, make, check_on):
    listing = await make.listing(await login.user())
    body = {"listing_id": listing.id, "reason": "spam", "captcha": "human"}
    assert (await api.post("/v1/reports", json=body)).status_code == 202


async def test_with_the_check_off_nothing_changes(api, login, make, monkeypatch):
    monkeypatch.setattr(settings, "turnstile_secret_key", "")
    listing = await make.listing(await login.user())
    body = {"listing_id": listing.id, "reason": "spam"}
    assert (await api.post("/v1/reports", json=body)).status_code == 202
