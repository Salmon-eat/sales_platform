"""The send history for the admin: which letters went to whom, which wait and which failed.

Addresses are personal data, so the page is for admins only and every read is journalled
(services.audit.SENSITIVE_READS). The letters themselves are never kept, only their trace.
"""

from datetime import datetime

from pydantic import BaseModel
from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Email, User
from app.models.email import EMAIL_STATUSES

PER_PAGE = 50
MAX_ID = 2**31 - 1  # users.id is a PostgreSQL integer


class EmailRow(BaseModel):
    id: int
    kind: str
    sender: str
    user_id: int | None
    # a queued letter goes to the address the person has when it is sent, so that one is shown;
    # a finished letter shows the address it went to
    to_email: str | None
    lang: str
    subject: str | None
    status: str
    attempts: int
    error: str | None
    created_at: datetime
    next_at: datetime
    sent_at: datetime | None


class EmailPage(BaseModel):
    items: list[EmailRow]
    total: int
    page: int
    per_page: int
    pages: int
    # letters in each status under the same search, for the tabs
    counts: dict[str, int]


def _filtered(q: str | None, kind: str | None) -> Select:
    query = select(Email, User.email).outerjoin(User, User.id == Email.user_id)
    if kind:
        query = query.where(Email.kind == kind)
    text = (q or "").strip()
    if text:
        like = "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        found = [Email.to_email.ilike(like, escape="\\"), User.email.ilike(like, escape="\\")]
        person = _person_id(text)
        if person is not None:
            found.append(Email.user_id == person)
        query = query.where(or_(*found))
    return query


def _person_id(text: str) -> int | None:
    """A person number only when it is plain digits that fit the id column."""
    if not (text.isascii() and text.isdigit()):
        return None
    number = int(text)
    return number if number <= MAX_ID else None


async def search(
    session: AsyncSession, *, q: str | None, kind: str | None, status: str | None, page: int
) -> EmailPage:
    """Newest first. `status` None means every status; the counts ignore it so the tabs stay full."""
    base = _filtered(q, kind)
    by_status = await _counts(session, base)
    listed = base.where(Email.status == status) if status else base
    total = by_status.get(status, 0) if status else sum(by_status.values())
    rows = (
        await session.execute(
            listed.order_by(Email.created_at.desc(), Email.id.desc())
            .limit(PER_PAGE)
            .offset((page - 1) * PER_PAGE)
        )
    ).all()
    return EmailPage(
        items=[_row(email, account_email) for email, account_email in rows],
        total=total,
        page=page,
        per_page=PER_PAGE,
        pages=-(-total // PER_PAGE),
        counts={s: by_status.get(s, 0) for s in EMAIL_STATUSES},
    )


async def _counts(session: AsyncSession, base: Select) -> dict[str, int]:
    found = base.subquery()
    rows = await session.execute(select(found.c.status, func.count()).group_by(found.c.status))
    return {status: count for status, count in rows.all()}


def _row(email: Email, account_email: str | None) -> EmailRow:
    return EmailRow(
        id=email.id,
        kind=email.kind,
        sender=email.sender,
        user_id=email.user_id,
        to_email=(account_email or email.to_email) if email.status == "queued" else email.to_email,
        lang=email.lang,
        subject=email.subject,
        status=email.status,
        attempts=email.attempts,
        error=email.error,
        created_at=email.created_at,
        next_at=email.next_at,
        sent_at=email.sent_at,
    )
