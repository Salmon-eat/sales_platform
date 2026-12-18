"""Who may use the admin API: nobody signed out, no ordinary user, managers for daily work, and only
admins for people, money, blocking and personal data.

Every admin endpoint is taken from the API's own description, so a new one is covered the day it is
added: if it forgets its guard, the first two tests fail."""

import re

import pytest

from app.main import app
from app.models import UserRole

FAKE_ID = "999999"


def admin_endpoints() -> list[tuple[str, str]]:
    paths = app.openapi()["paths"]
    return sorted(
        (method.upper(), re.sub(r"\{[^}]+\}", FAKE_ID, path))
        for path, methods in paths.items()
        if path.startswith("/v1/admin/") or path == "/v1/admin"
        for method in methods
    )


ENDPOINTS = admin_endpoints()

# what only an admin may do; a manager must be refused every one of them
ADMIN_ONLY = {
    ("GET", f"/v1/admin/applications/{FAKE_ID}/person-data"),
    ("POST", f"/v1/admin/applications/{FAKE_ID}/erase"),
    ("GET", "/v1/admin/audit"),
    ("PATCH", f"/v1/admin/request-directions/{FAKE_ID}"),
    ("POST", f"/v1/admin/orders/{FAKE_ID}/paid"),
    ("POST", f"/v1/admin/orders/{FAKE_ID}/cancel"),
    ("POST", "/v1/admin/plans"),
    ("PATCH", f"/v1/admin/plans/{FAKE_ID}"),
    ("POST", "/v1/admin/products"),
    ("PATCH", f"/v1/admin/products/{FAKE_ID}"),
    ("POST", "/v1/admin/start-offers"),
    ("PATCH", f"/v1/admin/start-offers/{FAKE_ID}"),
    ("POST", "/v1/admin/promo-codes"),
    ("PATCH", f"/v1/admin/promo-codes/{FAKE_ID}"),
    ("PATCH", f"/v1/admin/commissions/{FAKE_ID}"),
    ("POST", "/v1/admin/subscriptions"),
    ("POST", f"/v1/admin/subscriptions/{FAKE_ID}/cancel"),
    ("POST", f"/v1/admin/reports/users/{FAKE_ID}/block"),
    ("POST", f"/v1/admin/reports/users/{FAKE_ID}/unblock"),
    ("GET", "/v1/admin/people"),
    ("GET", f"/v1/admin/people/{FAKE_ID}"),
    # the send history shows addresses; campaigns write to many people at once
    ("GET", "/v1/admin/emails"),
    ("GET", "/v1/admin/campaigns"),
    ("POST", "/v1/admin/campaigns"),
    ("GET", f"/v1/admin/campaigns/{FAKE_ID}"),
    ("PUT", f"/v1/admin/campaigns/{FAKE_ID}"),
    ("DELETE", f"/v1/admin/campaigns/{FAKE_ID}"),
    ("GET", f"/v1/admin/campaigns/{FAKE_ID}/preview"),
    ("POST", f"/v1/admin/campaigns/{FAKE_ID}/test"),
    ("POST", f"/v1/admin/campaigns/{FAKE_ID}/send"),
    ("GET", "/v1/admin/users"),
    ("POST", "/v1/admin/users"),
    ("PATCH", f"/v1/admin/users/{FAKE_ID}"),
    ("POST", f"/v1/admin/users/{FAKE_ID}/logout-all"),
}


BY_ADMIN_ONLY = sorted(ADMIN_ONLY)


def test_the_admin_api_is_found_and_the_list_of_admin_only_endpoints_is_current():
    assert len(ENDPOINTS) > 40
    assert ADMIN_ONLY <= set(ENDPOINTS)


@pytest.mark.parametrize(("method", "path"), ENDPOINTS, ids=[f"{m} {p}" for m, p in ENDPOINTS])
async def test_nobody_signed_out_gets_in(api, method, path):
    assert (await api.request(method, path)).status_code == 401


@pytest.mark.parametrize(("method", "path"), ENDPOINTS, ids=[f"{m} {p}" for m, p in ENDPOINTS])
async def test_an_ordinary_user_is_refused_everywhere(api, login, method, path):
    headers = await login.headers(await login.user(UserRole.USER))
    assert (await api.request(method, path, headers=headers)).status_code == 403


@pytest.mark.parametrize(("method", "path"), BY_ADMIN_ONLY, ids=[f"{m} {p}" for m, p in BY_ADMIN_ONLY])
async def test_a_manager_is_refused_what_only_an_admin_may_do(api, login, method, path):
    headers = await login.headers(await login.user(UserRole.MANAGER))
    response = await api.request(method, path, headers=headers)
    assert (response.status_code, response.json()["detail"]) == (403, "Admin only")


# FastAPI runs the role guards before it validates the query or the body, so "not found" (made-up id)
# or "invalid" (no body sent) can only come back once the guard has let the request through
PAST_THE_GUARD = {200, 201, 204, 404, 409, 422}


@pytest.mark.parametrize(("method", "path"), BY_ADMIN_ONLY, ids=[f"{m} {p}" for m, p in BY_ADMIN_ONLY])
async def test_an_admin_gets_past_the_guard(api, login, method, path):
    headers = await login.headers(await login.user(UserRole.ADMIN))
    assert (await api.request(method, path, headers=headers)).status_code in PAST_THE_GUARD


STAFF_WORK = [(m, p) for m, p in ENDPOINTS if (m, p) not in ADMIN_ONLY]


@pytest.mark.parametrize(("method", "path"), STAFF_WORK, ids=[f"{m} {p}" for m, p in STAFF_WORK])
async def test_a_manager_does_everything_else_reads_and_changes_alike(api, login, method, path):
    headers = await login.headers(await login.user(UserRole.MANAGER))
    assert (await api.request(method, path, headers=headers)).status_code in PAST_THE_GUARD


# a moderator only looks after what readers see: the moderation queue, reports and reviews
MODERATOR_AREAS = ("/v1/admin/moderation", "/v1/admin/reports", "/v1/admin/reviews")
MODERATOR_WORK = [(m, p) for m, p in STAFF_WORK if p.startswith(MODERATOR_AREAS)]
NOT_FOR_MODERATORS = [(m, p) for m, p in ENDPOINTS if (m, p) not in MODERATOR_WORK]


def test_moderators_have_work_and_it_is_only_moderation():
    assert len(MODERATOR_WORK) >= 8
    assert not any("/applications" in p or "/employer-requests" in p for _, p in MODERATOR_WORK)


@pytest.mark.parametrize(("method", "path"), MODERATOR_WORK, ids=[f"{m} {p}" for m, p in MODERATOR_WORK])
async def test_a_moderator_does_moderation_reports_and_reviews(api, login, method, path):
    headers = await login.headers(await login.user(UserRole.MODERATOR))
    assert (await api.request(method, path, headers=headers)).status_code in PAST_THE_GUARD


@pytest.mark.parametrize(
    ("method", "path"), NOT_FOR_MODERATORS, ids=[f"{m} {p}" for m, p in NOT_FOR_MODERATORS]
)
async def test_a_moderator_is_refused_candidates_cvs_money_and_the_rest(api, login, method, path):
    headers = await login.headers(await login.user(UserRole.MODERATOR))
    assert (await api.request(method, path, headers=headers)).status_code == 403
