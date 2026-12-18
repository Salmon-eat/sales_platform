from datetime import date, datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, SmallInteger, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.request_directions import DIRECTION_KEYS
from app.models.base import Base, TimestampMixin

# The steps of a request, in the order the team usually takes them (the client's spec, 2026-12-18, §9).
SERVICE_STATUSES = (
    "new",
    "in_review",
    "needs_info",
    "contacted",
    "in_progress",
    "proposal_sent",
    "accepted",
    "done",
    "cancelled",
    "rejected",
)
FINAL_SERVICE_STATUSES = ("done", "cancelled", "rejected")
OPEN_SERVICE_STATUSES = tuple(s for s in SERVICE_STATUSES if s not in FINAL_SERVICE_STATUSES)
# what a change to a request can touch; the note's and the outcome's words are never copied into the history
SERVICE_EVENT_FIELDS = ("status", "assignee", "next_action_on", "staff_note", "agreed_amount", "outcome")


def _in(values: tuple[str, ...]) -> str:
    return ", ".join(f"'{v}'" for v in values)


class ServiceRequest(TimestampMixin, Base):
    """A request to the Citobazar team from a section's block or the PRO page: staff for a company, drivers,
    help with a home, a vehicle search, a consultation, a service. One queue, split by direction."""

    __tablename__ = "service_requests"
    __table_args__ = (
        CheckConstraint("headcount BETWEEN 1 AND 500", name="headcount_range"),
        CheckConstraint(f"direction IN ({_in(DIRECTION_KEYS)})", name="direction"),
        CheckConstraint(f"status IN ({_in(SERVICE_STATUSES)})", name="status"),
        CheckConstraint("agreed_amount >= 0", name="agreed_amount"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    direction: Mapped[str] = mapped_column(String(10), default="staff", server_default="staff", index=True)
    # empty for a private person; a company asking for staff or drivers always names itself
    company: Mapped[str | None] = mapped_column(String(200))
    contact_name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(320))
    messenger: Mapped[str] = mapped_column(String(20), default="phone", server_default="phone")
    text: Mapped[str] = mapped_column(Text)
    # what the direction's own form asked (app.core.request_directions), by field key
    answers: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    lang: Mapped[str] = mapped_column(String(2))
    status: Mapped[str] = mapped_column(String(20), default="new", server_default="new", index=True)
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consent_version: Mapped[str] = mapped_column(String(20))
    ip: Mapped[str | None] = mapped_column(String(45))
    # the team's side: who handles the request, when the next step is due, a working note, what was
    # agreed (euros, when the service has a price) and how it ended
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    next_action_on: Mapped[date | None] = mapped_column(Date)
    staff_note: Mapped[str | None] = mapped_column(Text)
    agreed_amount: Mapped[int | None]
    outcome: Mapped[str | None] = mapped_column(Text)
    # set once the team has been told by email; empty means the letter has not gone out yet
    staff_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )

    # where: every direction may name a province
    province_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"))
    # a company's request for staff (PRO-004), in fields the team sorts by; empty for other directions and
    # on requests sent before the form had them. The profession comes from the Empleo catalogue.
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    headcount: Mapped[int | None] = mapped_column(SmallInteger)
    salary_amount: Mapped[int | None]
    salary_period: Mapped[str | None] = mapped_column(String(10))
    contract: Mapped[str | None] = mapped_column(String(20))
    start_on: Mapped[date | None] = mapped_column(Date)
    requirements: Mapped[str] = mapped_column(Text, default="", server_default="")


class ServiceRequestEvent(Base):
    """One change to a request: who, when, which field, from what to what. Rows are only added (a database
    trigger refuses updates). Values are codes, ids, sums and dates, never personal data: the note and the
    outcome are recorded as changed, without their words."""

    __tablename__ = "service_request_events"
    __table_args__ = (CheckConstraint(f"field IN ({_in(SERVICE_EVENT_FIELDS)})", name="field"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("service_requests.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    field: Mapped[str] = mapped_column(String(20))
    old_value: Mapped[str | None] = mapped_column(String(40))
    new_value: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RequestDirection(Base):
    """Whether a direction takes requests now: its block shows and its form is open only while it does.
    A direction is switched on once the team confirms it has the specialists (the client's spec, §15)."""

    __tablename__ = "request_directions"
    __table_args__ = (CheckConstraint(f"key IN ({_in(DIRECTION_KEYS)})", name="key"),)

    key: Mapped[str] = mapped_column(String(10), primary_key=True)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
