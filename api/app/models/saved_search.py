"""A search somebody asked to be told about."""

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

MAX_SEARCHES = 20

# how long after the last letter the next one may go. The job runs hourly, so "a day" waits 23 hours:
# a letter at 9:05 is followed by one at 9:05 the next day, not at 10:05.
FREQUENCY_GAP = {
    "instant": timedelta(0),
    "daily": timedelta(hours=23),
    "weekly": timedelta(days=7) - timedelta(hours=1),
}
# after a letter that did not go, the search sits out a couple of hourly runs, so others are not held up
RETRY_GAP = timedelta(hours=3)


class SavedSearch(Base):
    __tablename__ = "saved_searches"
    __table_args__ = (
        CheckConstraint(
            "frequency IN ({})".format(", ".join(f"'{f}'" for f in FREQUENCY_GAP)), name="frequency"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(200))
    lang: Mapped[str] = mapped_column(String(2), default="es", server_default="es")
    section_key: Mapped[str | None] = mapped_column(String(50))
    category_slug: Mapped[str | None] = mapped_column(String(120))
    location_slug: Mapped[str | None] = mapped_column(String(120))
    # the remaining query params as they were in the URL: {"q": "piso", "price_max": "900"}
    params: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    notify: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    frequency: Mapped[str] = mapped_column(String(10), default="instant", server_default="instant")
    # the highest ad id this person has already been told about
    last_seen_id: Mapped[int] = mapped_column(default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # set when a letter failed: not tried again before this
    retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
