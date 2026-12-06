"""How one ad did over a period, for its author: the same events the site's analytics records."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import Date, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AnalyticsEvent, Application, Favorite, Listing
from app.schemas.my import DayViews, ListingStatsOut

SPAIN = ZoneInfo("Europe/Madrid")
# the periods the cabinet offers, in days
PERIODS = (7, 30, 90)


async def listing_stats(session: AsyncSession, listing: Listing, days: int) -> ListingStatsOut:
    since = datetime.now(UTC) - timedelta(days=days)
    events = AnalyticsEvent.listing_id == listing.id, AnalyticsEvent.created_at >= since
    views = AnalyticsEvent.type == "listing_view"

    totals = (
        await session.execute(
            select(
                func.count().filter(views),
                func.count(AnalyticsEvent.visitor.distinct()).filter(views),
                func.count().filter(AnalyticsEvent.type == "contact_click"),
            ).where(*events)
        )
    ).one()
    # the day in Spain, where the author lives and the site runs
    day = cast(func.timezone("Europe/Madrid", AnalyticsEvent.created_at), Date)
    counted = dict(
        (await session.execute(select(day, func.count()).where(*events, views).group_by(day))).all()
    )
    applications = await session.scalar(
        select(func.count()).where(Application.listing_id == listing.id, Application.created_at >= since)
    )
    favorites = await session.scalar(
        select(func.count()).where(Favorite.listing_id == listing.id, Favorite.created_at >= since)
    )
    return ListingStatsOut(
        days=days,
        views=totals[0],
        visitors=totals[1],
        contacts=totals[2],
        applications=applications or 0,
        favorites=favorites or 0,
        by_day=[DayViews(day=d, views=counted.get(d, 0)) for d in _days(since)],
    )


def _days(since: datetime) -> list[date]:
    """Every day of the period in Spain up to today there, quiet ones too, so the bars keep their
    place in time (counted from both ends, as a clock change can add or drop a calendar day)."""
    first, today = since.astimezone(SPAIN).date(), datetime.now(SPAIN).date()
    return [first + timedelta(days=n) for n in range((today - first).days + 1)]
