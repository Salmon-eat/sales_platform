"""A visitor's request to the author of one ad: a viewing (a flat, a car) or a quote (a service).

The owner's decision of 2026-12-14 (spec §13, item 4): the request goes only to that ad's author, or to the
managers by hand when the ad has no author account (an agency ad). Never broadcast, never paid through us.
A direct request lives in the buyer–seller chat, whose messages are its history; a manager's request is an
Application, whose own status the team moves.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, LargeBinary, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

REQUEST_KINDS = ("viewing", "quote")
# viewing: proposed -> confirmed | countered | declined; countered -> confirmed | declined
# quote: submitted -> answered | declined
# withdrawn: the visitor took it back; expired: the viewing's time passed before anyone confirmed it
REQUEST_STATUSES = (
    "proposed",
    "countered",
    "confirmed",
    "submitted",
    "answered",
    "declined",
    "withdrawn",
    "expired",
)
OPEN_REQUEST_STATUSES = ("proposed", "countered", "submitted")
MAX_DESCRIPTION = 2000
MAX_LOCATION = 200
MAX_REQUEST_PHOTOS = 3


class ContactRequest(Base):
    __tablename__ = "contact_requests"
    __table_args__ = (
        # the naming convention turns it into ck_contact_requests_one_target, as the migration has it
        CheckConstraint("(conversation_id IS NULL) <> (application_id IS NULL)", name="one_target"),
        # one open request of a kind per chat: a double submit is a 409, not a second request
        Index(
            "uq_contact_requests_open",
            "conversation_id",
            "kind",
            unique=True,
            postgresql_where=text("status IN ('proposed', 'countered', 'submitted')"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))
    conversation_id: Mapped[int | None] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    application_id: Mapped[int | None] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), unique=True
    )
    # a direct request's state; a manager's request follows its Application's status instead
    status: Mapped[str | None] = mapped_column(String(12))
    # grows on every step, so an action on a stale screen is refused instead of overwriting another
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    proposed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    description: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(MAX_LOCATION))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ContactRequestPhoto(Base):
    """A photo of the work to quote: private, shown only to the two sides of the chat or to the team."""

    __tablename__ = "contact_request_photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("contact_requests.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(default=0, server_default="0")
    width: Mapped[int]
    height: Mapped[int]
    size: Mapped[int]
    # a JPEG without EXIF, read only when the photo itself is asked for
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
