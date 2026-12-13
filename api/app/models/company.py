"""A firm in the directory: a permanent page with reviews, found by what the firm does."""

from datetime import datetime

from sqlalchemy import Boolean, ColumnElement, DateTime, ForeignKey, Integer, String, Text, and_
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin
from app.models.user import working_accounts

COMPANY_STATUSES = ("draft", "pending", "active", "rejected", "hidden")
MAX_ABOUT = 4000
MAX_CATEGORIES = 8


class Company(TimestampMixin, Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    # the address of the page: /{lang}/firmy/{slug}
    slug: Mapped[str] = mapped_column(String(140), unique=True)
    # the language the firm wrote its own text in; we never machine-translate it
    lang: Mapped[str] = mapped_column(String(2), default="es", server_default="es")
    about: Mapped[str] = mapped_column(Text, default="", server_default="")
    city_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="SET NULL"))
    address: Mapped[str | None] = mapped_column(String(200))
    hours: Mapped[str | None] = mapped_column(String(200))
    # what the firm does, as taxonomy category ids: the catalogue filters like the rest of the site
    category_ids: Mapped[list[int]] = mapped_column(ARRAY(Integer), default=list, server_default="{}")

    phone: Mapped[str | None] = mapped_column(String(20))
    whatsapp: Mapped[str | None] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(320))
    site: Mapped[str | None] = mapped_column(String(200))
    logo: Mapped[str | None] = mapped_column(String(200))

    status: Mapped[str] = mapped_column(String(20), default="draft", server_default="draft")
    reject_reason: Mapped[str | None] = mapped_column(String(40))
    reject_note: Mapped[str | None] = mapped_column(Text)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    moderated_by: Mapped[int | None]
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # what the firm wants Citobazar for: direction -> its needs (app/core/pro_directions); the manager reads
    # it while checking the firm. It verifies nothing and buys nothing
    directions: Mapped[dict[str, list[str]]] = mapped_column(JSONB, default=dict, server_default="{}")
    # who the manager talks to about the firm
    contact_name: Mapped[str | None] = mapped_column(String(120))
    # paid placement: the firm sits at the top of the directory until this moment
    promoted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


def shown_publicly() -> ColumnElement[bool]:
    """The one rule for a firm anybody can see: approved, and its owner's account still works. A blocked
    or deleted owner takes the page, its contacts and its "business" badge down with them."""
    return and_(Company.status == "active", Company.owner_id.in_(working_accounts()))
