"""Every letter the site sends: the queue of letters waiting to go out and the history of those that went.

A letter for an event (an ad approved, a payment) is written to this table in the same transaction as
the event itself, so a rollback takes the letter back too and a crash after the commit only delays it:
the worker sends what is queued. Letters that must go at once (the sign-in code, the worker's own
notices) are written here as they are sent. The row keeps what was sent and how it went, never the text
of a letter (a sign-in code must not sit in a table).
"""

from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, SmallInteger, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# queued: waits for the worker; sent: the mail service took it; failed: gave up after the last try;
# skipped: nobody to send it to (no address, account closed, letters switched off)
EMAIL_STATUSES = ("queued", "sent", "failed", "skipped")
# which address it goes out from: automatic notices, news and offers, the support team
EMAIL_SENDERS = ("noreply", "info", "support")
# letters sent to many at once (a newsletter campaign): they wait until no event letter is due
BULK_KIND = "campaign"
# as SQL literals, the same in the partial indexes and in the worker's queries, so they match
IS_BULK = f"kind = '{BULK_KIND}'"
NOT_BULK = f"kind <> '{BULK_KIND}'"


class Email(Base):
    __tablename__ = "emails"
    __table_args__ = (
        CheckConstraint("status IN ({})".format(", ".join(f"'{s}'" for s in EMAIL_STATUSES)), name="status"),
        CheckConstraint("sender IN ({})".format(", ".join(f"'{s}'" for s in EMAIL_SENDERS)), name="sender"),
        # the worker's two questions, each answered from its own index: which event letter is due
        # now, and only when none is, which newsletter letter
        Index(
            "ix_emails_due_events",
            "next_at",
            "id",
            postgresql_where=text(f"status = 'queued' AND {NOT_BULK}"),
        ),
        Index(
            "ix_emails_due_bulk", "next_at", "id", postgresql_where=text(f"status = 'queued' AND {IS_BULK}")
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    sender: Mapped[str] = mapped_column(String(10), default="noreply", server_default="noreply")
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    # filled when the letter goes: a queued letter goes to the address the person has by then
    to_email: Mapped[str | None] = mapped_column(String(320), index=True)
    lang: Mapped[str] = mapped_column(String(2))
    subject: Mapped[str | None] = mapped_column(String(300))
    # what the letter is built from (titles, sums, links), taken when the event happened
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    # one letter per event: a second approval of the same ad or a repeated payment callback adds nothing
    ref: Mapped[str | None] = mapped_column(String(80), unique=True)
    status: Mapped[str] = mapped_column(String(10), default="queued", server_default="queued")
    attempts: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    error: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    next_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LetterText(Base):
    """The team's own wording of an event letter in one language. An empty field keeps our default
    (services.event_letters.TEXTS), so a reset is deleting the row."""

    __tablename__ = "letter_texts"

    kind: Mapped[str] = mapped_column(String(30), primary_key=True)
    lang: Mapped[str] = mapped_column(String(2), primary_key=True)
    subject: Mapped[str | None] = mapped_column(String(300))
    title: Mapped[str | None] = mapped_column(String(300))
    intro: Mapped[str | None] = mapped_column(Text)
    button: Mapped[str | None] = mapped_column(String(100))
    note: Mapped[str | None] = mapped_column(Text)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
