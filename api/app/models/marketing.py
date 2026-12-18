"""Consent to the newsletter (Spain: LSSI art. 21 and GDPR).

Advertising letters need a separate, express consent that can be proven: accepting the privacy policy
is not it. The person ticks a separate box when registering or turns on a switch in the account, and
can leave at any moment by the link in any letter. No confirming letter (owner, 2026-12-18): the
address is already proven by the sign-in code or by Google. The user row keeps where they are now; this
log keeps how they got there (which wording, when, from where), and is never rewritten.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# where the person stands
MARKETING_STATES = ("off", "on")
# what happened: they said yes, they left
MARKETING_EVENTS = ("subscribed", "withdrawn")
# where it happened
MARKETING_SOURCES = ("account", "sign_in", "email_link", "account_deleted")


class MarketingConsent(Base):
    """One step of a person's newsletter consent, kept as proof: what text they saw, when, from where."""

    __tablename__ = "marketing_consents"
    __table_args__ = (
        CheckConstraint(f"event IN {MARKETING_EVENTS}", name="event"),
        CheckConstraint(f"source IN {MARKETING_SOURCES}", name="source"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # the account row is never erased (deleting an account wipes its contacts, the row stays); the log
    # refuses to lose rows, so an account with a consent history cannot be erased either
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    event: Mapped[str] = mapped_column(String(10))
    source: Mapped[str] = mapped_column(String(20))
    # the address they subscribed or left with (the account's may change later)
    email: Mapped[str | None] = mapped_column(String(320))
    # the version of the consent wording shown, so the exact text can be produced later
    text_version: Mapped[str] = mapped_column(String(20))
    lang: Mapped[str] = mapped_column(String(2))
    ip: Mapped[str | None] = mapped_column(String(45))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
