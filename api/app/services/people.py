"""Site visitors as the admin sees them: find a person, open their card, block or unblock them.

Team accounts are managed on the users screen, so they never show up here.
"""

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Company, Listing, ListingReport, User, UserRole

PER_PAGE = 50


def _ads():
    return select(func.count()).where(Listing.owner_id == User.id).correlate(User).scalar_subquery()


def _reports_against():
    return (
        select(func.count())
        .select_from(ListingReport)
        .join(Listing, Listing.id == ListingReport.listing_id)
        .where(Listing.owner_id == User.id)
        .correlate(User)
        .scalar_subquery()
    )


def _found(q: str | None, state: str) -> Select:
    query = select(User).where(User.role == UserRole.USER)
    if state == "active":
        query = query.where(User.is_active, User.deleted_at.is_(None))
    elif state == "blocked":
        query = query.where(User.is_active.is_(False), User.deleted_at.is_(None))
    elif state == "deleted":
        query = query.where(User.deleted_at.is_not(None))
    text = (q or "").strip()
    if text:
        like = f"%{text.replace('%', '').replace('_', '')}%"
        found = [User.email.ilike(like), User.name.ilike(like)]
        if text.isdigit():
            found.append(User.id == int(text))
        query = query.where(or_(*found))
    return query


def _row(user: User, ads: int, reports: int) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "created_at": user.created_at,
        "last_login_at": user.last_login_at,
        "is_active": user.is_active,
        "blocked_reason": user.blocked_reason,
        "deleted": user.deleted_at is not None,
        "ads": ads,
        "reports_against": reports,
    }


async def search(session: AsyncSession, q: str | None, state: str, page: int) -> dict:
    found = _found(q, state).subquery()
    total = await session.scalar(select(func.count()).select_from(found)) or 0
    rows = (
        await session.execute(
            _found(q, state)
            .add_columns(_ads(), _reports_against())
            .order_by(User.created_at.desc(), User.id.desc())
            .limit(PER_PAGE)
            .offset((page - 1) * PER_PAGE)
        )
    ).all()
    return {
        "items": [_row(user, ads, reports) for user, ads, reports in rows],
        "total": total,
        "page": page,
        "per_page": PER_PAGE,
        "pages": -(-total // PER_PAGE),
    }


async def card(session: AsyncSession, user: User) -> dict:
    """One person: their ads, the reports about those ads, and their firm if they have one."""
    ads = list(
        await session.scalars(
            select(Listing)
            .where(Listing.owner_id == user.id)
            .options(selectinload(Listing.translations))
            .order_by(Listing.created_at.desc())
            .limit(PER_PAGE)
        )
    )
    reports = (
        await session.execute(
            select(ListingReport, Listing.id)
            .join(Listing, Listing.id == ListingReport.listing_id)
            .where(Listing.owner_id == user.id)
            .order_by(ListingReport.created_at.desc())
            .limit(PER_PAGE)
        )
    ).all()
    company = await session.scalar(select(Company).where(Company.owner_id == user.id))
    total_ads = await session.scalar(select(func.count()).where(Listing.owner_id == user.id)) or 0
    total_reports = await session.scalar(select(_reports_against()).where(User.id == user.id)) or 0
    return {
        **_row(user, total_ads, total_reports),
        "listings": [
            {
                "id": ad.id,
                "title": ad.translations[0].title if ad.translations else "",
                "status": ad.status,
                "created_at": ad.created_at,
            }
            for ad in ads
        ],
        "reports": [
            {
                "id": report.id,
                "listing_id": listing_id,
                "reason": report.reason,
                "status": report.status,
                "created_at": report.created_at,
            }
            for report, listing_id in reports
        ],
        "company": (
            {"id": company.id, "name": company.name, "slug": company.slug, "status": company.status}
            if company
            else None
        ),
    }
