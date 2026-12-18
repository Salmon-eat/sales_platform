"""A newsletter campaign: one letter from info@ to everybody who said yes to news and offers.

It is written in one language and goes to the people who read the site in it. Sending queues one
letter per person in the outbox (models.email) with the campaign's text frozen in it, so editing or
deleting the campaign later changes nothing already sent.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# draft: being written, can be changed; sent: its letters are queued, it can no longer change
CAMPAIGN_STATUSES = ("draft", "sent")


class Campaign(Base):
    __tablename__ = "campaigns"
    __table_args__ = (
        CheckConstraint(
            "status IN ({})".format(", ".join(f"'{s}'" for s in CAMPAIGN_STATUSES)), name="status"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    lang: Mapped[str] = mapped_column(String(2))
    subject: Mapped[str] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(String(300))
    # plain text; an empty line starts a new paragraph
    body: Mapped[str] = mapped_column(Text)
    button_label: Mapped[str | None] = mapped_column(String(100))
    button_url: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(10), default="draft", server_default="draft")
    recipients: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # the draft's version for "send what was previewed": the real moment of the change, not the start
    # of its transaction, so two changes never share it
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.clock_timestamp()
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
