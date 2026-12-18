"""Requests to the Citobazar team as the team's work: taking one in, the queue, one request, changing it,
the directions that take requests, and telling the team by email that a new one came in.

The letter goes from the worker, not from the visitor's request: a slow or failing mail server must not
slow down or break the form. Until the letter has gone out, the worker keeps trying for a day; after that
the request carries a visible "not announced" mark in the admin instead of retrying forever.
"""

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.request_directions import BY_KEY, DIRECTIONS, AnswerError, clean_answers, describe
from app.core.sections import is_jobs_section
from app.models import Category, Location, Section, User
from app.models.enums import STAFF_ROLES
from app.models.i18n import tr
from app.models.service_request import (
    OPEN_SERVICE_STATUSES,
    RequestDirection,
    ServiceRequest,
    ServiceRequestEvent,
)
from app.schemas.common import Page
from app.schemas.pages import EmployerRequestIn
from app.schemas.service_request import (
    AdminDirection,
    AdminServiceRequest,
    AdminServiceRequestUpdate,
    DirectionOut,
    ServiceRequestIn,
    StaffMember,
)
from app.services.letters import Button, Letter
from app.services.outbox import deliver

log = logging.getLogger("bazarcito.service_requests")

TEAM_TZ = ZoneInfo("Europe/Madrid")
# the worker gives the letter this long before it stops retrying and the admin shows the failure
RETRY_FOR = timedelta(days=1)
# a letter not sent after this long counts as failed in the admin (the worker runs every few minutes)
NOTICE_GRACE = timedelta(minutes=15)
# one run of the worker handles at most this many requests, so a slow mail server cannot stall it
BATCH_LIMIT = 20
# what the history keeps of each field; the note's and the outcome's words may name people
TRACKED = ("status", "assignee", "next_action_on", "staff_note", "agreed_amount", "outcome")
WORDS_ONLY_CHANGED = ("staff_note", "outcome")


def team_today() -> date:
    return datetime.now(TEAM_TZ).date()


def is_due(row: ServiceRequest, today: date) -> bool:
    return (
        row.status in OPEN_SERVICE_STATUSES and row.next_action_on is not None and row.next_action_on <= today
    )


def notice_failed(row: ServiceRequest, now: datetime) -> bool:
    return row.staff_notified_at is None and row.created_at < now - NOTICE_GRACE


# ---------- the directions ----------


async def enabled_keys(session: AsyncSession) -> set[str]:
    return set(await session.scalars(select(RequestDirection.key).where(RequestDirection.is_enabled)))


async def open_directions(session: AsyncSession) -> list[DirectionOut]:
    """The directions taking requests now, with their forms, in the spec's order."""
    enabled = await enabled_keys(session)
    return [DirectionOut.model_validate(describe(d)) for d in DIRECTIONS if d.key in enabled]


async def admin_directions(session: AsyncSession) -> list[AdminDirection]:
    enabled = await enabled_keys(session)
    return [AdminDirection(key=d.key, page=d.page, is_enabled=d.key in enabled) for d in DIRECTIONS]


async def switch_direction(session: AsyncSession, key: str, is_enabled: bool) -> list[AdminDirection]:
    row = await session.get(RequestDirection, key, with_for_update=True)
    if row is None:
        # the migration made a row for each direction; one added to the code later starts here
        row = RequestDirection(key=key)
        session.add(row)
    row.is_enabled = is_enabled
    await session.commit()
    return await admin_directions(session)


# ---------- taking a request in ----------


async def _check_province(session: AsyncSession, province_id: int | None) -> None:
    if province_id is None:
        return
    province = await session.get(Location, province_id)
    if province is None or province.level != "provincia":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "province")


async def _check_open(session: AsyncSession, key: str) -> None:
    """A switched-off direction takes no requests, whichever form or address they come from."""
    if key not in await enabled_keys(session):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "direction")


async def check_needs(session: AsyncSession, body: EmployerRequestIn) -> None:
    """The staff direction takes requests; the profession must be one of the Empleo catalogue, the
    province a real one: the team sorts and matches requests by them, so free values are refused."""
    await _check_open(session, "staff")
    section_key = await session.scalar(
        select(Section.key)
        .join(Category, Category.section_id == Section.id)
        .where(Category.id == body.category_id, Category.is_enabled, Category.open_for_posts)
    )
    if not is_jobs_section(section_key):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "category")
    await _check_province(session, body.province_id)


async def build_request(session: AsyncSession, body: ServiceRequestIn) -> ServiceRequest:
    """A direction's request as it will be stored, once it is checked: the direction takes requests and
    has a form of its own, the company is there when the direction needs one, the answers fit the form."""
    direction = BY_KEY[body.direction]
    if not direction.fields:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "direction")
    await _check_open(session, body.direction)
    company = body.company or None
    if direction.company == "required" and not company:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "company")
    if direction.company == "none":
        company = None
    try:
        answers = clean_answers(direction, body.answers)
    except AnswerError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"answers.{error}") from error
    await _check_province(session, body.province_id)
    return ServiceRequest(
        **body.model_dump(
            include={
                "direction",
                "contact_name",
                "phone",
                "email",
                "messenger",
                "province_id",
                "text",
                "lang",
            }
        ),
        company=company,
        answers=answers,
    )


# ---------- the queue ----------


class _Names:
    """Profession and province names for a page of requests, in the admin's language, in two queries."""

    def __init__(self, professions: dict[int, str], provinces: dict[int, str]) -> None:
        self.professions = professions
        self.provinces = provinces

    @classmethod
    async def load(cls, session: AsyncSession, rows: list[ServiceRequest], lang: str) -> "_Names":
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
    row: ServiceRequest, assignee: User | None, names: _Names, today: date, now: datetime
) -> AdminServiceRequest:
    return AdminServiceRequest(
        id=row.id,
        direction=row.direction,
        company=row.company,
        contact_name=row.contact_name,
        phone=row.phone,
        email=row.email,
        messenger=row.messenger,
        province=names.provinces.get(row.province_id) if row.province_id else None,
        answers=row.answers,
        category_id=row.category_id,
        profession=names.professions.get(row.category_id) if row.category_id else None,
        headcount=row.headcount,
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
        agreed_amount=row.agreed_amount,
        outcome=row.outcome,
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


@dataclass(frozen=True)
class QueueFilter:
    """What the team narrows the queue by (the spec's §10): every field left empty does not narrow."""

    direction: str | None = None
    status: str | None = None
    due: bool = False
    assignee_id: int | None = None
    category_id: int | None = None
    province_id: int | None = None
    # a direction's kind of request (answers.need: a car, a valuation, a consultation on taxes)
    need: str | None = None
    created_from: date | None = None
    created_to: date | None = None

    def conditions(self, today: date) -> list:
        conds = []
        if self.direction:
            conds.append(ServiceRequest.direction == self.direction)
        if self.status:
            conds.append(ServiceRequest.status == self.status)
        if self.due:
            conds += [
                ServiceRequest.status.in_(OPEN_SERVICE_STATUSES),
                ServiceRequest.next_action_on.is_not(None),
                ServiceRequest.next_action_on <= today,
            ]
        if self.assignee_id is not None:
            conds.append(ServiceRequest.assignee_id == self.assignee_id)
        if self.category_id is not None:
            conds.append(ServiceRequest.category_id == self.category_id)
        if self.province_id is not None:
            conds.append(ServiceRequest.province_id == self.province_id)
        if self.need:
            conds.append(ServiceRequest.answers["need"].astext == self.need)
        # the team's days: a request sent at 00:30 in Madrid is that day's, whatever UTC says
        if self.created_from:
            conds.append(ServiceRequest.created_at >= datetime.combine(self.created_from, time(), TEAM_TZ))
        # the last calendar day has no next one; it bounds nothing anyway
        if self.created_to and self.created_to < date.max:
            next_day = self.created_to + timedelta(days=1)
            conds.append(ServiceRequest.created_at < datetime.combine(next_day, time(), TEAM_TZ))
        return conds


async def list_requests(
    session: AsyncSession, filters: QueueFilter, *, lang: str, page: int, per_page: int
) -> Page[AdminServiceRequest]:
    today = team_today()
    conds = filters.conditions(today)
    total = await session.scalar(select(func.count()).select_from(ServiceRequest).where(*conds)) or 0
    rows = list(
        await session.scalars(
            select(ServiceRequest)
            .where(*conds)
            .order_by(ServiceRequest.created_at.desc(), ServiceRequest.id.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    )
    staff = await _staff_by_id(session, {r.assignee_id for r in rows if r.assignee_id})
    now = datetime.now(UTC)
    names = await _Names.load(session, rows, lang)
    items = [_out(r, staff.get(r.assignee_id) if r.assignee_id else None, names, today, now) for r in rows]
    return Page(items=items, total=total, page=page, per_page=per_page)


async def _get(session: AsyncSession, request_id: int, lock: bool = False) -> ServiceRequest:
    # lock: a change holds the row until it commits, so two people editing at once take turns and
    # the history records each real "from → to"
    row = await session.get(ServiceRequest, request_id, with_for_update=lock, populate_existing=lock)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return row


async def get_request(session: AsyncSession, request_id: int, lang: str) -> AdminServiceRequest:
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


def _tracked(row: ServiceRequest) -> dict[str, object]:
    return {
        "status": row.status,
        "assignee": row.assignee_id,
        "next_action_on": row.next_action_on,
        "staff_note": row.staff_note,
        "agreed_amount": row.agreed_amount,
        "outcome": row.outcome,
    }


def _words(value: str | None) -> str | None:
    return (value or "").strip() or None


async def update_request(
    session: AsyncSession, request_id: int, body: AdminServiceRequestUpdate, lang: str, actor: User
) -> AdminServiceRequest:
    row = await _get(session, request_id, lock=True)
    before = _tracked(row)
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
        row.staff_note = _words(body.staff_note)
    if "agreed_amount" in sent:
        row.agreed_amount = body.agreed_amount
    if "outcome" in sent:
        row.outcome = _words(body.outcome)
    after = _tracked(row)
    for field in TRACKED:
        old, new = before[field], after[field]
        if old == new:
            continue
        old_value, new_value = (None, None) if field in WORDS_ONLY_CHANGED else (_code(old), _code(new))
        session.add(
            ServiceRequestEvent(
                request_id=row.id, actor_id=actor.id, field=field, old_value=old_value, new_value=new_value
            )
        )
    await session.commit()
    await session.refresh(row)
    return await get_request(session, request_id, lang)


async def history(session: AsyncSession, request_id: int) -> list[dict]:
    """Oldest change first. A person shows by name (assignees and who made the change), the rest as
    stored: status codes, sums and dates the admin translates."""
    await _get(session, request_id)
    events = list(
        await session.scalars(
            select(ServiceRequestEvent)
            .where(ServiceRequestEvent.request_id == request_id)
            .order_by(ServiceRequestEvent.created_at, ServiceRequestEvent.id)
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
        "Nueva solicitud ({direction}): {who} (#{number})",
        "Nueva solicitud n.º {number}",
        "Ha llegado una solicitud ({direction}) de {who}.",
        "Abrir en el panel",
    ),
    "en": (
        "New request ({direction}): {who} (#{number})",
        "New request No. {number}",
        "A request ({direction}) has come in from {who}.",
        "Open in the admin",
    ),
    "uk": (
        "Нова заявка ({direction}): {who} (#{number})",
        "Нова заявка №{number}",
        "Надійшла заявка ({direction}) від {who}.",
        "Відкрити в адмінці",
    ),
    "ru": (
        "Новая заявка ({direction}): {who} (#{number})",
        "Новая заявка №{number}",
        "Пришла заявка ({direction}) от {who}.",
        "Открыть в админке",
    ),
}
# the direction's name in the letter, in the admin's languages
DIRECTION_NAMES = {
    "es": {
        "drivers": "conductores",
        "staff": "personal",
        "realty": "inmobiliaria",
        "motor": "vehículos y recambios",
        "legal": "extranjería y asesoría",
        "services": "servicios",
    },
    "en": {
        "drivers": "drivers",
        "staff": "staff",
        "realty": "real estate",
        "motor": "vehicles and parts",
        "legal": "immigration and advice",
        "services": "services",
    },
    "uk": {
        "drivers": "водії",
        "staff": "персонал",
        "realty": "нерухомість",
        "motor": "транспорт і запчастини",
        "legal": "легалізація й консультації",
        "services": "послуги",
    },
    "ru": {
        "drivers": "водители",
        "staff": "персонал",
        "realty": "недвижимость",
        "motor": "транспорт и запчасти",
        "legal": "легализация и консультации",
        "services": "услуги",
    },
}


def notice_letter(lang: str, row: ServiceRequest) -> Letter:
    """Only who sent it (the company, or the person): contacts and the request itself stay in the admin."""
    lang = lang if lang in NOTICE else "es"
    subject, title, line, button = NOTICE[lang]
    who = " ".join((row.company or row.contact_name).split())  # a line break would break the email header
    fields = {"direction": DIRECTION_NAMES[lang][row.direction], "who": who, "number": row.id}
    url = f"{settings.public_site_url.rstrip('/')}/admin/requests/{row.id}"
    return Letter(
        kind="request",
        lang=lang,
        subject=subject.format(**fields),
        title=title.format(**fields),
        paragraphs=(line.format(**fields),),
        button=Button(button, url),
    )


async def notify_staff(session: AsyncSession) -> int:
    """Worker job: one letter per new request to every reachable team member. A request counts as
    announced once at least one letter has gone out, so nobody gets it twice."""
    now = datetime.now(UTC)
    pending = list(
        await session.scalars(
            select(ServiceRequest)
            .where(ServiceRequest.staff_notified_at.is_(None), ServiceRequest.created_at > now - RETRY_FOR)
            .order_by(ServiceRequest.id)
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
            sent = await deliver(session, member, notice_letter(member.lang, row)) or sent
        if sent:
            row.staff_notified_at = datetime.now(UTC)
            # saved at once: if a later request fails, this one is not announced twice
            await session.commit()
            announced += 1
        else:
            log.warning("request #%s: no team member could be told by email", row.id)
    return announced
