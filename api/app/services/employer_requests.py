"""Employers' requests for staff as the team's work: the list, one request, changing it, and telling the
team by email that a new one came in.

The letter goes from the worker, not from the visitor's request: a slow or failing mail server must not
slow down or break the form. Until the letter has gone out, the worker keeps trying for a day; after that
the request carries a visible "not announced" mark in the admin instead of retrying forever.
"""

import logging
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.sections import is_jobs_section
from app.models import Category, Location, Section, User
from app.models.application import OPEN_STATUSES
from app.models.enums import STAFF_ROLES
from app.models.i18n import tr
from app.models.pages import EmployerRequest, EmployerRequestEvent
from app.schemas.common import Page
from app.schemas.employer_request import AdminEmployerRequest, AdminEmployerRequestUpdate, StaffMember
from app.schemas.pages import EmployerRequestIn
from app.services.notify import deliver

log = logging.getLogger("bazarcito.employer_requests")

TEAM_TZ = ZoneInfo("Europe/Madrid")
# the worker gives the letter this long before it stops retrying and the admin shows the failure
RETRY_FOR = timedelta(days=1)
# a letter not sent after this long counts as failed in the admin (the worker runs every few minutes)
NOTICE_GRACE = timedelta(minutes=15)
# one run of the worker handles at most this many requests, so a slow mail server cannot stall it
BATCH_LIMIT = 20


def team_today() -> date:
    return datetime.now(TEAM_TZ).date()


def is_due(row: EmployerRequest, today: date) -> bool:
    return row.status in OPEN_STATUSES and row.next_action_on is not None and row.next_action_on <= today


def notice_failed(row: EmployerRequest, now: datetime) -> bool:
    return row.staff_notified_at is None and row.created_at < now - NOTICE_GRACE


async def check_needs(session: AsyncSession, body: EmployerRequestIn) -> None:
    """The profession must be one of the Empleo catalogue, the province a real one: the team sorts and
    matches requests by them, so free values are refused."""
    section_key = await session.scalar(
        select(Section.key)
        .join(Category, Category.section_id == Section.id)
        .where(Category.id == body.category_id, Category.is_enabled, Category.open_for_posts)
    )
    if not is_jobs_section(section_key):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "category")
    province = await session.get(Location, body.province_id)
    if province is None or province.level != "provincia":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "province")


class _Names:
    """Profession and province names for a page of requests, in the admin's language, in two queries."""

    def __init__(self, professions: dict[int, str], provinces: dict[int, str]) -> None:
        self.professions = professions
        self.provinces = provinces

    @classmethod
    async def load(cls, session: AsyncSession, rows: list[EmployerRequest], lang: str) -> "_Names":
        category_ids = {r.category_id for r in rows if r.category_id}
        province_ids = {r.province_id for r in rows if r.province_id}
        categories = await session.scalars(select(Category).where(Category.id.in_(category_ids)))
        provinces = await session.scalars(select(Location).where(Location.id.in_(province_ids)))
        return cls(
            {c.id: tr(c.name, lang) for c in categories},
            {p.id: tr(p.names, lang) for p in provinces},
        )


def _member(user: User | None) -> StaffMember | None:
    return StaffMember(id=user.id, name=user.name, email=user.email) if user else None


def _out(
    row: EmployerRequest, assignee: User | None, names: _Names, today: date, now: datetime
) -> AdminEmployerRequest:
    return AdminEmployerRequest(
        id=row.id,
        company=row.company,
        contact_name=row.contact_name,
        phone=row.phone,
        email=row.email,
        messenger=row.messenger,
        category_id=row.category_id,
        profession=names.professions.get(row.category_id) if row.category_id else None,
        headcount=row.headcount,
        province=names.provinces.get(row.province_id) if row.province_id else None,
        salary_amount=row.salary_amount,
        salary_period=row.salary_period,
        contract=row.contract,
        start_on=row.start_on,
        requirements=row.requirements,
        text=row.text,
        lang=row.lang,
        status=row.status,
        assignee=_member(assignee),
        next_action_on=row.next_action_on,
        staff_note=row.staff_note,
        consent_at=row.consent_at,
        consent_version=row.consent_version,
        created_at=row.created_at,
        updated_at=row.updated_at,
        due=is_due(row, today),
        notice_failed=notice_failed(row, now),
    )


async def _staff_by_id(session: AsyncSession, ids: set[int]) -> dict[int, User]:
    if not ids:
        return {}
    users = await session.scalars(select(User).where(User.id.in_(ids)))
    return {u.id: u for u in users}


async def list_requests(
    session: AsyncSession,
    *,
    status_: str | None,
    due: bool,
    assignee_id: int | None,
    category_id: int | None,
    lang: str,
    page: int,
    per_page: int,
) -> Page[AdminEmployerRequest]:
    today = team_today()
    conds = []
    if status_:
        conds.append(EmployerRequest.status == status_)
    if due:
        conds += [
            EmployerRequest.status.in_(OPEN_STATUSES),
            EmployerRequest.next_action_on.is_not(None),
            EmployerRequest.next_action_on <= today,
        ]
    if assignee_id is not None:
        conds.append(EmployerRequest.assignee_id == assignee_id)
    if category_id is not None:
        conds.append(EmployerRequest.category_id == category_id)
    total = await session.scalar(select(func.count()).select_from(EmployerRequest).where(*conds)) or 0
    rows = list(
        await session.scalars(
            select(EmployerRequest)
            .where(*conds)
            .order_by(EmployerRequest.created_at.desc(), EmployerRequest.id.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    )
    staff = await _staff_by_id(session, {r.assignee_id for r in rows if r.assignee_id})
    now = datetime.now(UTC)
    names = await _Names.load(session, rows, lang)
    items = [_out(r, staff.get(r.assignee_id) if r.assignee_id else None, names, today, now) for r in rows]
    return Page(items=items, total=total, page=page, per_page=per_page)


async def _get(session: AsyncSession, request_id: int, lock: bool = False) -> EmployerRequest:
    # lock: a change holds the row until it commits, so two people editing at once take turns and
    # the history records each real "from → to"
    row = await session.get(EmployerRequest, request_id, with_for_update=lock, populate_existing=lock)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return row


async def get_request(session: AsyncSession, request_id: int, lang: str) -> AdminEmployerRequest:
    row = await _get(session, request_id)
    assignee = await session.get(User, row.assignee_id) if row.assignee_id else None
    return _out(row, assignee, await _Names.load(session, [row], lang), team_today(), datetime.now(UTC))


async def staff_members(session: AsyncSession) -> list[StaffMember]:
    """Who a request can be given to: active team members."""
    users = await session.scalars(
        select(User).where(User.role.in_(STAFF_ROLES), User.is_active).order_by(User.name, User.email)
    )
    return [StaffMember(id=u.id, name=u.name, email=u.email) for u in users]


def _code(value: object) -> str | None:
    return None if value is None else str(value)


async def update_request(
    session: AsyncSession, request_id: int, body: AdminEmployerRequestUpdate, lang: str, actor: User
) -> AdminEmployerRequest:
    row = await _get(session, request_id, lock=True)
    before = {
        "status": row.status,
        "assignee": row.assignee_id,
        "next_action_on": row.next_action_on,
        "staff_note": row.staff_note,
    }
    sent = body.model_fields_set
    if "assignee_id" in sent and body.assignee_id is not None:
        assignee = await session.get(User, body.assignee_id)
        if assignee is None or not assignee.is_active or assignee.role not in STAFF_ROLES:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "assignee_not_staff")
    if "status" in sent and body.status is not None:
        row.status = body.status
    if "assignee_id" in sent:
        row.assignee_id = body.assignee_id
    if "next_action_on" in sent:
        row.next_action_on = body.next_action_on
    if "staff_note" in sent:
        note = (body.staff_note or "").strip()
        row.staff_note = note or None
    after = {
        "status": row.status,
        "assignee": row.assignee_id,
        "next_action_on": row.next_action_on,
        "staff_note": row.staff_note,
    }
    for field, old in before.items():
        new = after[field]
        if old == new:
            continue
        # the note's words may name people: the history only says it changed
        old_value, new_value = (None, None) if field == "staff_note" else (_code(old), _code(new))
        session.add(
            EmployerRequestEvent(
                request_id=row.id, actor_id=actor.id, field=field, old_value=old_value, new_value=new_value
            )
        )
    await session.commit()
    await session.refresh(row)
    return await get_request(session, request_id, lang)


async def history(session: AsyncSession, request_id: int) -> list[dict]:
    """Oldest change first. A person shows by name (assignees and who made the change), the rest as
    stored: status codes and dates the admin translates."""
    await _get(session, request_id)
    events = list(
        await session.scalars(
            select(EmployerRequestEvent)
            .where(EmployerRequestEvent.request_id == request_id)
            .order_by(EmployerRequestEvent.created_at, EmployerRequestEvent.id)
        )
    )
    people = {e.actor_id for e in events if e.actor_id}
    for e in events:
        if e.field == "assignee":
            people |= {int(v) for v in (e.old_value, e.new_value) if v}
    staff = await _staff_by_id(session, people)

    def person(user_id: int | str | None) -> str | None:
        user = staff.get(int(user_id)) if user_id else None
        return (user.name or user.email) if user else None

    return [
        {
            "at": e.created_at,
            "by": person(e.actor_id),
            "field": e.field,
            "old": person(e.old_value) if e.field == "assignee" else e.old_value,
            "new": person(e.new_value) if e.field == "assignee" else e.new_value,
        }
        for e in events
    ]


# ---------- telling the team ----------

# The admin speaks es, en, uk and ru; a team member with another site language gets Spanish.
NOTICE = {
    "es": (
        "Nueva solicitud de empresa: {company} (#{number})",
        "Una empresa ha pedido personal: {company}.\n\nÁbrela en el panel: {url}",
    ),
    "en": (
        "New employer request: {company} (#{number})",
        "A company has asked for staff: {company}.\n\nOpen it in the admin: {url}",
    ),
    "uk": (
        "Нова заявка роботодавця: {company} (#{number})",
        "Компанія шукає працівників: {company}.\n\nВідкрити в адмінці: {url}",
    ),
    "ru": (
        "Новая заявка работодателя: {company} (#{number})",
        "Компания ищет сотрудников: {company}.\n\nОткрыть в админке: {url}",
    ),
}


def notice_letter(lang: str, company: str, request_id: int) -> tuple[str, str]:
    """Subject and text. Only the company's name: contacts and the request itself stay in the admin."""
    subject, body = NOTICE.get(lang, NOTICE["es"])
    company = " ".join(company.split())  # a line break in the name would break the email header
    url = f"{settings.public_site_url.rstrip('/')}/admin/employer-requests/{request_id}"
    return subject.format(company=company, number=request_id), body.format(company=company, url=url)


async def notify_staff(session: AsyncSession) -> int:
    """Worker job: one letter per new request to every reachable team member. A request counts as
    announced once at least one letter has gone out, so nobody gets it twice."""
    now = datetime.now(UTC)
    pending = list(
        await session.scalars(
            select(EmployerRequest)
            .where(EmployerRequest.staff_notified_at.is_(None), EmployerRequest.created_at > now - RETRY_FOR)
            .order_by(EmployerRequest.id)
            .limit(BATCH_LIMIT)
        )
    )
    if not pending:
        return 0
    team = list(await session.scalars(select(User).where(User.role.in_(STAFF_ROLES), User.is_active)))
    announced = 0
    for row in pending:
        sent = False
        for member in team:
            subject, body = notice_letter(member.lang, row.company, row.id)
            sent = await deliver(member, subject, body) or sent
        if sent:
            row.staff_notified_at = datetime.now(UTC)
            # saved at once: if a later request fails, this one is not announced twice
            await session.commit()
            announced += 1
        else:
            log.warning("employer request #%s: no team member could be told by email", row.id)
    return announced
