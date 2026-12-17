"""The staff action journal: what is recorded, what is never recorded, who may read it, and that the
database refuses to rewrite it."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import pytest
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import DBAPIError

from app.main import app as api_app
from app.models import AuditEntry, ServiceRequest, UserRole
from app.services import audit

SECRET_NOTE = "Call Ana on +34 600 111 222, CV attached"


# ---------- without a database ----------


ALLOWED = frozenset({"staff_note", "status", "note"})


def test_only_field_names_are_kept_never_values():
    body = b'{"staff_note": "Call Ana on +34 600 111 222", "status": "in_progress"}'
    assert audit.field_names(body, ALLOWED) == ["staff_note", "status"]


@pytest.mark.parametrize("body", [b"", b"[1, 2]", b"not json", b'"text"', b"[" * 5000 + b"]" * 5000])
def test_bodies_that_are_not_a_small_json_object_give_no_names(body):
    assert audit.field_names(body, ALLOWED) == []


def test_a_big_body_is_not_parsed():
    assert audit.field_names(b'{"note": "' + b"x" * audit.MAX_BODY + b'"}', ALLOWED) == []


def test_keys_the_endpoint_does_not_declare_are_dropped():
    # a key could itself carry data (an email, a phone): only the endpoint's own field names pass
    assert audit.field_names(b'{"ana@example.com": 1, "email": 2, "note": 3}', ALLOWED) == ["note"]


def test_only_plain_numeric_path_ids_are_kept():
    # an Arabic-Indic three passes str.isdigit(), yet it is no id we ever issue
    params = {"request_id": "12", "slug": "ana-garcia", "file_id": "\u0663", "big": "9" * 40}
    assert audit.target_of(params) == {"request_id": 12}


def test_changes_and_sensitive_reads_are_journalled_ordinary_reads_are_not():
    assert audit.is_audited("PATCH", "/admin/requests/{request_id}")
    assert audit.is_audited("GET", "/admin/applications/{application_id}/files/{file_id}")
    assert audit.is_audited("GET", "/admin/applications")
    # a request to the team may come from a private person: opening the queue is on record too
    assert audit.is_audited("GET", "/admin/requests")
    assert not audit.is_audited("GET", "/admin/requests/staff")
    assert not audit.is_audited("POST", "/account/me")


@pytest.mark.parametrize("declared", ["/v1/admin/users/{user_id}", "/admin/users/{user_id}"])
def test_the_route_has_one_form_whatever_fastapi_reports(declared):
    class Route:
        path = declared

    assert audit.declared_route(Route()) == "/admin/users/{user_id}"


@pytest.mark.parametrize(
    ("content_type", "json"),
    [
        ("application/json", True),
        ("application/json; charset=utf-8", True),
        ("application/vnd.citobazar+json", True),
        ("text/plain", False),
        ("multipart/form-data; boundary=x", False),
    ],
)
def test_json_media_types_match_what_fastapi_parses(content_type, json):
    assert audit.is_json(content_type) is json


def test_area_of_a_route():
    assert audit.area_of("/admin/requests/{request_id}") == "requests"


# ---------- against the test database ----------


async def make_request(db) -> ServiceRequest:
    row = ServiceRequest(
        company="Transportes Prueba",
        contact_name="Ana",
        phone="+34600111222",
        text="Two CE drivers",
        lang="es",
        consent_at=datetime.now(UTC),
        consent_version="test",
    )
    db.add(row)
    await db.flush()
    return row


async def journal(db) -> list[AuditEntry]:
    return list(await db.scalars(select(AuditEntry).order_by(AuditEntry.id)))


async def test_a_change_is_journalled_without_what_was_written(api, db, login):
    manager = await login.user(UserRole.MANAGER)
    request = await make_request(db)
    response = await api.patch(
        f"/v1/admin/requests/{request.id}",
        json={"status": "in_progress", "staff_note": SECRET_NOTE},
        headers=await login.headers(manager),
    )
    assert response.status_code == 200

    [entry] = await journal(db)
    assert entry.actor_id == manager.id
    assert (entry.method, entry.route) == ("PATCH", "/admin/requests/{request_id}")
    assert entry.area == "requests"
    assert entry.target == {"request_id": request.id}
    assert entry.fields == ["staff_note", "status"]
    assert entry.status == 200
    row = (await db.execute(text("SELECT row_to_json(a)::text FROM audit_log a"))).scalar_one()
    assert SECRET_NOTE not in row and "Ana" not in row and "in_progress" not in row


async def test_a_refused_attempt_is_journalled_too(api, db, login):
    user = await login.user(UserRole.USER)
    response = await api.patch(
        "/v1/admin/requests/1", json={"status": "done"}, headers=await login.headers(user)
    )
    assert response.status_code == 403
    [entry] = await journal(db)
    assert (entry.actor_id, entry.status) == (user.id, 403)


async def test_a_refused_attempt_keeps_no_unknown_keys_or_odd_ids(api, db, login):
    user = await login.user(UserRole.USER)
    response = await api.patch(
        "/v1/admin/requests/\u0663",
        json={"status": "done", "ana@example.com": "+34 600 111 222"},
        headers=await login.headers(user),
    )
    assert response.status_code == 403
    [entry] = await journal(db)
    assert (entry.target, entry.fields) == ({}, ["status"])


async def test_looking_at_people_is_journalled_other_lists_are_not(api, db, login):
    manager = await login.user(UserRole.MANAGER)
    headers = await login.headers(manager)
    await api.get("/v1/admin/request-directions", headers=headers)
    await api.get("/v1/admin/applications", headers=headers)
    await api.get("/v1/admin/applications/999999", headers=headers)
    await api.get("/v1/admin/requests", headers=headers)
    assert [(e.method, e.route, e.target) for e in await journal(db)] == [
        ("GET", "/admin/applications", {}),
        ("GET", "/admin/applications/{application_id}", {"application_id": 999999}),
        ("GET", "/admin/requests", {}),
    ]


@asynccontextmanager
async def broken_journal() -> AsyncIterator[None]:
    raise ConnectionError("journal database is down")
    yield


async def test_candidates_are_not_shown_when_the_look_cannot_be_journalled(api, db, login):
    manager = await login.user(UserRole.MANAGER)
    headers = await login.headers(manager)
    request = await make_request(db)
    api_app.state.audit_sessions = broken_journal

    assert (await api.get("/v1/admin/applications", headers=headers)).status_code == 503
    # a change has already happened by then; its answer is kept and the failure goes to the log
    response = await api.patch(
        f"/v1/admin/requests/{request.id}", json={"status": "in_progress"}, headers=headers
    )
    assert response.status_code == 200
    # lists outside the journal are not affected
    assert (await api.get("/v1/admin/request-directions", headers=headers)).status_code == 200


async def test_nobody_signed_in_leaves_no_entry(api, db):
    assert (await api.patch("/v1/admin/requests/1", json={})).status_code == 401
    assert await journal(db) == []


async def test_only_an_admin_reads_the_journal(api, db, login):
    manager = await login.user(UserRole.MANAGER)
    admin = await login.user(UserRole.ADMIN)
    request = await make_request(db)
    manager_headers = await login.headers(manager)
    await api.patch(
        f"/v1/admin/requests/{request.id}", json={"status": "in_progress"}, headers=manager_headers
    )

    assert (await api.get("/v1/admin/audit", headers=manager_headers)).status_code == 403
    response = await api.get("/v1/admin/audit", headers=await login.headers(admin))
    assert response.status_code == 200
    # reading the journal is a plain read, so the manager's change is the only entry
    [change] = response.json()["items"]
    assert (change["actor_id"], change["actor_name"], change["fields"]) == (
        manager.id,
        manager.name,
        ["status"],
    )


async def test_the_database_refuses_to_change_or_remove_entries(db):
    db.add(AuditEntry(actor_id=1, method="POST", route="/v1/admin/x", area="x", status=200))
    await db.flush()
    for statement in (update(AuditEntry).values(status=500), delete(AuditEntry), text("TRUNCATE audit_log")):
        with pytest.raises(DBAPIError, match="append-only"):
            async with db.begin_nested():
                await db.execute(statement)
    assert len(await journal(db)) == 1
