"""Plans given to a person or a firm. Only the team gives one for now, by hand: nothing renews or
charges by itself (the client's rule: no automatic charge without an agreed subscription)."""

import calendar
from datetime import UTC, date, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Company, Plan, Subscription, User
from app.models.i18n import tr
from app.services.pricing import today


def add_months(start: date, months: int) -> date:
    """The same day so many months later; the 31st becomes the month's last day."""
    month = start.month - 1 + months
    year, month = start.year + month // 12, month % 12 + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))


async def assign(
    session: AsyncSession,
    staff: User,
    *,
    plan_key: str,
    months: int,
    email: str | None = None,
    company_id: int | None = None,
    note: str | None = None,
    starts_on: date | None = None,
) -> Subscription:
    if (email is None) == (company_id is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "email_or_company")
    plan = await session.scalar(select(Plan).where(Plan.key == plan_key))
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown_plan")
    user_id = None
    if email is not None:
        user = await session.scalar(
            select(User).where(func.lower(User.email) == email.strip().lower(), User.deleted_at.is_(None))
        )
        if user is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown_user")
        user_id = user.id
    elif await session.get(Company, company_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "unknown_company")
    start = starts_on or today()
    row = Subscription(
        user_id=user_id,
        company_id=company_id,
        plan_id=plan.id,
        price=plan.price,
        period=plan.period,
        starts_on=start,
        ends_on=add_months(start, months),
        note=note,
        created_by=staff.id,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return row


async def cancel(session: AsyncSession, subscription_id: int) -> Subscription:
    row = await session.get(Subscription, subscription_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    if row.status == "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "already_cancelled")
    row.status, row.cancelled_at = "cancelled", datetime.now(UTC)
    await session.commit()
    await session.refresh(row)
    return row


async def listing(session: AsyncSession, state: str | None = None, limit: int = 200) -> list[Subscription]:
    """Newest first; "expired" is worked out from the dates, as it is never stored."""
    on = today()
    query = select(Subscription)
    if state == "active":
        query = query.where(Subscription.status == "active", Subscription.ends_on >= on)
    elif state == "expired":
        query = query.where(Subscription.status == "active", Subscription.ends_on < on)
    elif state == "cancelled":
        query = query.where(Subscription.status == "cancelled")
    rows = await session.scalars(
        query.order_by(Subscription.created_at.desc(), Subscription.id.desc()).limit(limit)
    )
    return list(rows.all())


async def as_dicts(session: AsyncSession, rows: list[Subscription], lang: str = "uk") -> list[dict[str, Any]]:
    """Rows for the admin, with the plan and who has it: one query per kind of name, never per row."""
    if not rows:
        return []
    plan_ids = {r.plan_id for r in rows}
    user_ids = {r.user_id for r in rows if r.user_id}
    company_ids = {r.company_id for r in rows if r.company_id}
    plans = {p.id: p for p in await session.scalars(select(Plan).where(Plan.id.in_(plan_ids)))}
    emails = (
        dict((await session.execute(select(User.id, User.email).where(User.id.in_(user_ids)))).all())
        if user_ids
        else {}
    )
    firms = (
        dict(
            (await session.execute(select(Company.id, Company.name).where(Company.id.in_(company_ids)))).all()
        )
        if company_ids
        else {}
    )
    on = today()
    out = []
    for r in rows:
        plan = plans.get(r.plan_id)
        out.append(
            {
                "id": r.id,
                "plan_key": plan.key if plan else None,
                "plan_name": tr(plan.name, lang) if plan else None,
                "user_id": r.user_id,
                "company_id": r.company_id,
                "who": emails.get(r.user_id) if r.user_id else firms.get(r.company_id),
                "price": r.price,
                "period": r.period,
                "starts_on": r.starts_on,
                "ends_on": r.ends_on,
                "status": r.state(on),
                "provider": r.provider,
                "note": r.note,
                "created_at": r.created_at,
                "cancelled_at": r.cancelled_at,
            }
        )
    return out


async def as_dict(session: AsyncSession, row: Subscription, lang: str = "uk") -> dict[str, Any]:
    return (await as_dicts(session, [row], lang))[0]
