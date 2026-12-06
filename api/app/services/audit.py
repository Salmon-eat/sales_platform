"""What goes into the staff action journal (app.models.audit) and how it is written.

Every change made through the admin is recorded, and so is opening a candidate's personal data or CV
file: in PRO, who looked at a CV matters as much as who changed something. Only signed-in staff are
recorded; anonymous noise against /admin stays in the plain server log."""

import asyncio
import json
import logging
import re
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal
from app.models.audit import AuditEntry
from app.models.user import User
from app.schemas.audit import AuditEntryOut
from app.schemas.common import Page

log = logging.getLogger("bazarcito.audit")

# Routes are kept as declared inside the API, without the "/v1" mount prefix: depending on the
# FastAPI version the matched route carries it or not, so it is stripped to one form.
API_VERSION_PREFIX = "/v1"
ADMIN_PREFIX = "/admin/"

# reads that show a candidate's personal data, the list included (it shows names and phones);
# every other read in the admin is not journalled
SENSITIVE_READS = frozenset(
    {
        "/admin/applications",
        "/admin/applications/{application_id}",
        "/admin/applications/{application_id}/files/{file_id}",
        "/admin/applications/{application_id}/person-data",
        "/admin/people",
        "/admin/people/{user_id}",
    }
)

MAX_FIELDS = 40
MAX_BODY = 64 * 1024  # admin forms are small; bigger or unsized bodies are not read for the journal
PATH_ID = re.compile(r"[0-9]{1,18}")
# staff traffic is small; these only matter when the database is slow or down
WRITERS = 2
MAX_PENDING = 500

SessionFactory = Callable[[], AbstractAsyncContextManager[AsyncSession]]

# entries being written; kept so the tasks are not garbage-collected and can be awaited on shutdown
_pending: set[asyncio.Task[None]] = set()
_writers = asyncio.Semaphore(WRITERS)


def is_audited(method: str, route: str) -> bool:
    if not route.startswith(ADMIN_PREFIX):
        return False
    return method != "GET" or route in SENSITIVE_READS


def declared_route(route: object) -> str:
    """ "/admin/employer-requests/{request_id}", whether the matched route says "/v1/admin/..." or not."""
    return str(getattr(route, "path", "")).removeprefix(API_VERSION_PREFIX)


def area_of(route: str) -> str:
    """ "/admin/employer-requests/{request_id}" -> "employer-requests"."""
    return route.removeprefix(ADMIN_PREFIX).split("/", 1)[0][:40]


def schema_fields(route: object) -> frozenset[str]:
    """The body fields the endpoint declares (names and aliases). Only these can reach the journal:
    a key the endpoint does not know could itself be data (an email, a phone)."""
    body_field = getattr(route, "body_field", None)
    model = getattr(getattr(body_field, "field_info", None), "annotation", None)
    if not (isinstance(model, type) and issubclass(model, BaseModel)):
        return frozenset()
    names = set(model.model_fields)
    names.update(f.alias for f in model.model_fields.values() if f.alias)
    return frozenset(names)


def field_names(body: bytes, allowed: frozenset[str]) -> list[str]:
    """Which declared fields the JSON body sent, never their values. Anything else gives no names."""
    if not body or not allowed or len(body) > MAX_BODY:
        return []
    try:
        data = json.loads(body)
    except (ValueError, RecursionError):
        return []
    if not isinstance(data, dict):
        return []
    return sorted(k for k in data if k in allowed)[:MAX_FIELDS]


def target_of(path_params: dict[str, object]) -> dict[str, int]:
    """The numeric ids from the path; anything that is not a plain id is left out."""
    return {name: int(value) for name, value in path_params.items() if PATH_ID.fullmatch(str(value))}


def is_json(content_type: str) -> bool:
    """The media types FastAPI parses as JSON: application/json and application/*+json."""
    media = content_type.split(";", 1)[0].strip().lower()
    return media == "application/json" or (media.startswith("application/") and media.endswith("+json"))


async def readable_body(request: Request) -> bytes:
    """The body for the journal, read only when it is a small JSON body of known size: nothing big
    is buffered before the request is even routed or checked."""
    if request.method == "GET" or not is_json(request.headers.get("content-type", "")):
        return b""
    size = request.headers.get("content-length", "")
    if not size.isascii() or not size.isdigit() or int(size) > MAX_BODY:
        return b""
    return await request.body()


def journal(request: Request, status: int, body: bytes, sessions: SessionFactory | None = None) -> None:
    """Queues the entry for a request that is done. Never raises: a journal problem is logged and the
    staff member still gets the answer their request produced."""
    try:
        actor_id = getattr(request.state, "user_id", None)
        route = request.scope.get("route")
        path = declared_route(route)
        if actor_id is None or not is_audited(request.method, path):
            return
        entry = AuditEntry(
            actor_id=actor_id,
            method=request.method,
            route=path[:200],
            area=area_of(path),
            target=target_of(request.path_params),
            fields=field_names(body, schema_fields(route)),
            status=status,
        )
    except Exception:
        log.exception("audit entry not prepared: %s %s", request.method, request.url.path)
        return
    if len(_pending) >= MAX_PENDING:
        # the database is not keeping up: the entry goes to the server log instead of being dropped
        log.error(
            "audit backlog full, entry logged only: actor=%s %s %s target=%s fields=%s status=%s",
            entry.actor_id,
            entry.method,
            entry.route,
            entry.target,
            entry.fields,
            entry.status,
        )
        return
    # written after the response, so a request never waits for a second database connection
    task = asyncio.create_task(record(entry, sessions or SessionLocal))
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def drain() -> None:
    """Waits for the entries still being written (shutdown, tests)."""
    while _pending:
        await asyncio.gather(*list(_pending))


async def record(entry: AuditEntry, sessions: SessionFactory = SessionLocal) -> None:
    """Writes one row in a session of its own. A failure is logged loudly; the change it describes
    has already happened and stays."""
    try:
        async with _writers, sessions() as session:
            session.add(entry)
            await session.commit()
    except Exception:
        log.exception("audit entry not written: actor=%s %s %s", entry.actor_id, entry.method, entry.route)


async def entries(
    session: AsyncSession, *, actor_id: int | None, area: str | None, page: int, per_page: int
) -> Page[AuditEntryOut]:
    """Newest first, for the admin's journal page."""
    conds = []
    if actor_id is not None:
        conds.append(AuditEntry.actor_id == actor_id)
    if area:
        conds.append(AuditEntry.area == area)
    total = await session.scalar(select(func.count()).select_from(AuditEntry).where(*conds)) or 0
    rows = await session.execute(
        select(AuditEntry, User.name)
        .outerjoin(User, User.id == AuditEntry.actor_id)
        .where(*conds)
        .order_by(AuditEntry.id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    items = [
        AuditEntryOut(
            id=entry.id,
            at=entry.at,
            actor_id=entry.actor_id,
            actor_name=name,
            method=entry.method,
            route=entry.route,
            area=entry.area,
            target=entry.target,
            fields=entry.fields,
            status=entry.status,
        )
        for entry, name in rows
    ]
    return Page(items=items, total=total, page=page, per_page=per_page)
