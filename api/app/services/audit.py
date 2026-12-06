"""What goes into the staff action journal (app.models.audit) and how it is written.

Every change made through the admin is recorded, and so is opening a candidate's personal data or CV
file: in PRO, who looked at a CV matters as much as who changed something. Only signed-in staff are
recorded; anonymous noise against /admin stays in the plain server log."""

import json
import logging
import re
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal
from app.models.audit import AuditEntry
from app.models.user import User
from app.schemas.audit import AuditEntryOut
from app.schemas.common import Page

log = logging.getLogger("bazarcito.audit")

ADMIN_PREFIX = "/v1/admin/"

# reads that show a candidate's personal data; every other read in the admin is not journalled
SENSITIVE_READS = frozenset(
    {
        "/v1/admin/applications/{application_id}",
        "/v1/admin/applications/{application_id}/files/{file_id}",
        "/v1/admin/applications/{application_id}/person-data",
    }
)

MAX_FIELDS = 40
MAX_BODY = 64 * 1024  # admin forms are small; a bigger body is not parsed just to list its keys
FIELD_NAME = re.compile(r"[a-z][a-z0-9_]{0,59}")

SessionFactory = Callable[[], AbstractAsyncContextManager[AsyncSession]]


def is_audited(method: str, route: str) -> bool:
    if not route.startswith(ADMIN_PREFIX):
        return False
    return method != "GET" or route in SENSITIVE_READS


def area_of(route: str) -> str:
    """ "/v1/admin/employer-requests/{request_id}" -> "employer-requests"."""
    return route.removeprefix(ADMIN_PREFIX).split("/", 1)[0][:40]


def field_names(body: bytes) -> list[str]:
    """The top-level keys of a JSON object body, never the values. Anything else gives no names."""
    if not body or len(body) > MAX_BODY:
        return []
    try:
        data = json.loads(body)
    except ValueError:
        return []
    if not isinstance(data, dict):
        return []
    return sorted(k for k in data if isinstance(k, str) and FIELD_NAME.fullmatch(k))[:MAX_FIELDS]


def target_of(path_params: dict[str, object]) -> dict[str, int | str]:
    """Path ids as they were in the URL, numbers kept as numbers."""
    target: dict[str, int | str] = {}
    for name, value in path_params.items():
        text = str(value)[:60]
        target[name] = int(text) if text.isdigit() else text
    return target


async def record(entry: AuditEntry, sessions: SessionFactory = SessionLocal) -> None:
    """Writes one row in a session of its own, after the request is done. A journal failure is logged
    loudly but does not turn a change that already happened into an error for the staff member."""
    try:
        async with sessions() as session:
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
