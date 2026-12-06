from datetime import date, datetime
from typing import Any

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, SmallInteger, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class SeoPage(Base):
    """Counters and index state of a list page (spec §6: thresholds with a 14-day hysteresis)."""

    __tablename__ = "seo_pages"

    id: Mapped[int] = mapped_column(primary_key=True)
    path_key: Mapped[str] = mapped_column(String(300), unique=True)  # lang|section|category|feature|location
    lang: Mapped[str] = mapped_column(String(2))
    section_key: Mapped[str] = mapped_column(String(50))
    category_key: Mapped[str | None] = mapped_column(String(100))  # Spanish slug
    feature: Mapped[str | None] = mapped_column(String(50))
    location_slug: Mapped[str | None] = mapped_column(String(120))
    tier: Mapped[str] = mapped_column(String(20))
    active_count: Mapped[int] = mapped_column(default=0, server_default="0")
    threshold: Mapped[int] = mapped_column(default=0, server_default="0")
    indexable: Mapped[bool] = mapped_column(default=False, server_default="false")
    below_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_listing_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    title_override: Mapped[str | None] = mapped_column(String(200))
    description_override: Mapped[str | None] = mapped_column(String(400))
    recounted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ContentBlock(Base):
    __tablename__ = "content_blocks"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(100))
    lang: Mapped[str] = mapped_column(String(2))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="", server_default="")
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # set when the team edits the text in the admin: from then on seed-content leaves it alone
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    edited_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class EmployerRequest(TimestampMixin, Base):
    __tablename__ = "employer_requests"
    __table_args__ = (CheckConstraint("headcount BETWEEN 1 AND 500", name="headcount_range"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    company: Mapped[str] = mapped_column(String(200))
    contact_name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(320))
    messenger: Mapped[str] = mapped_column(String(20), default="phone", server_default="phone")
    text: Mapped[str] = mapped_column(Text)
    lang: Mapped[str] = mapped_column(String(2))
    # the same life cycle as a candidate's request: new → in_progress → done / rejected
    status: Mapped[str] = mapped_column(String(20), default="new", server_default="new", index=True)
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consent_version: Mapped[str] = mapped_column(String(20))
    ip: Mapped[str | None] = mapped_column(String(45))
    # the team's side: who handles the request, when the next step is due, a working note
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    next_action_on: Mapped[date | None] = mapped_column(Date)
    staff_note: Mapped[str | None] = mapped_column(Text)
    # set once the team has been told by email; empty means the letter has not gone out yet
    staff_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # what the company needs, in fields the team can sort by (PRO-004). Empty on requests sent before
    # the form had them. The profession comes from the Empleo catalogue, the same list vacancies use.
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    headcount: Mapped[int | None] = mapped_column(SmallInteger)
    province_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"))
    salary_amount: Mapped[int | None]
    salary_period: Mapped[str | None] = mapped_column(String(10))
    contract: Mapped[str | None] = mapped_column(String(20))
    start_on: Mapped[date | None] = mapped_column(Date)
    requirements: Mapped[str] = mapped_column(Text, default="", server_default="")


# what a change to a request can touch; the note's text is never copied into the history
REQUEST_EVENT_FIELDS = ("status", "assignee", "next_action_on", "staff_note")


class EmployerRequestEvent(Base):
    """One change to an employer's request: who, when, which field, from what to what. Rows are only
    added (a database trigger refuses updates). Values are codes, ids and dates, never personal data:
    the note is recorded as changed, without its text."""

    __tablename__ = "employer_request_events"
    __table_args__ = (
        CheckConstraint(
            "field IN ({})".format(", ".join(f"'{f}'" for f in REQUEST_EVENT_FIELDS)), name="field"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(
        ForeignKey("employer_requests.id", ondelete="CASCADE"), index=True
    )
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    field: Mapped[str] = mapped_column(String(20))
    old_value: Mapped[str | None] = mapped_column(String(40))
    new_value: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
