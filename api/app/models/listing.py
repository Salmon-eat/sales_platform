from datetime import date, datetime
from typing import Any

from geoalchemy2 import Geography
from sqlalchemy import (
    ColumnElement,
    Date,
    DateTime,
    ForeignKey,
    SmallInteger,
    String,
    Text,
    and_,
    func,
    or_,
    select,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin
from app.models.company import Company, shown_publicly
from app.models.user import working_accounts

# a visitor's ad goes draft -> pending (waiting for a manager) -> active or rejected
LISTING_STATUSES = ("draft", "pending", "active", "paused", "expired", "closed", "rejected")
# a driver can be paid per trip (owner, 2026-12-14); a price is never "per trip"
SALARY_PERIODS = ("hour", "day", "week", "month", "trip")
# a vacancy says whether its salary is before or after taxes
SALARY_BASES = ("gross", "net")
PRICE_PERIODS = ("hour", "day", "week", "month")
# fixed: a number; negotiable: a number, open to offers; free: giving it away; from: "starting at"
PRICE_KINDS = ("fixed", "negotiable", "free", "from")
MAX_PHOTOS = 10
SCHEDULES = ("full", "part", "weekends", "shifts")
CONTRACTS = ("indefinido", "temporal", "fijo_discontinuo")
# private: posted by a visitor about their own thing, not by a company
SOURCES = ("agency", "partner", "employer", "private")
LOCATION_SCOPES = ("local", "spain_wide")
# where the point came from (app.services.listing_point): the author's published pin, a copy of the
# town's point, or an older point nobody confirmed
POINT_SOURCES = ("pin", "town", "unknown")
# who sells, as buyers filter it: a business or a private person (spec §5)
SELLERS = ("pro", "private")


class Listing(TimestampMixin, Base):
    __tablename__ = "listings"

    id: Mapped[int] = mapped_column(primary_key=True)
    section_id: Mapped[int] = mapped_column(ForeignKey("sections.id", ondelete="RESTRICT"))
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="RESTRICT"))
    # always a municipality; NULL only for location_scope = spain_wide
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id", ondelete="RESTRICT"))
    location_scope: Mapped[str] = mapped_column(String(20), default="local", server_default="local")
    # own point (warehouse, polígono) or a copy of the municipality point for radius search
    geog: Mapped[Any | None] = mapped_column(Geography("POINT", srid=4326, spatial_index=False))
    point_source: Mapped[str] = mapped_column(String(10), default="town", server_default="unknown")
    status: Mapped[str] = mapped_column(String(20), default="draft", server_default="draft")
    original_lang: Mapped[str] = mapped_column(String(2))

    salary_min: Mapped[int | None]
    salary_max: Mapped[int | None]
    salary_period: Mapped[str | None] = mapped_column(String(10))
    salary_monthly_min: Mapped[int | None]
    # gross | net; required with every new salary, older ads may lack it
    salary_basis: Mapped[str | None] = mapped_column(String(5))

    # outside the jobs section the price is what people look at first
    price: Mapped[int | None]
    price_period: Mapped[str | None] = mapped_column(String(10))  # null = one-off, else month/day/hour
    # fixed | negotiable | free | from
    price_kind: Mapped[str] = mapped_column(String(12), default="fixed", server_default="fixed")
    currency: Mapped[str] = mapped_column(String(3), default="EUR", server_default="EUR")

    housing: Mapped[bool] = mapped_column(default=False, server_default="false")
    no_language: Mapped[bool] = mapped_column(default=False, server_default="false")
    no_experience: Mapped[bool] = mapped_column(default=False, server_default="false")
    # the employer asks for a CV; otherwise a candidate applies with the short form alone
    cv_required: Mapped[bool] = mapped_column(default=False, server_default="false")
    schedule: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list, server_default="{}")
    contract: Mapped[str | None] = mapped_column(String(20))
    # hiring details shown on the card page: "5 places", "from 1 October", "urgent", "for 3 months"
    vacancies: Mapped[int | None] = mapped_column(SmallInteger)
    start_date: Mapped[date | None] = mapped_column(Date)
    is_urgent: Mapped[bool] = mapped_column(default=False, server_default="false")
    duration_months: Mapped[int | None] = mapped_column(SmallInteger)
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    contact: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")
    # optional questions to the candidate (app.services.questions): [{"key": "licence_c"}, ...]
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, server_default="[]")

    source: Mapped[str] = mapped_column(String(20), default="agency", server_default="agency")
    employer_name: Mapped[str | None] = mapped_column(String(200))
    # the trade in the author's words, in a category that asks for it ("Other")
    other_profession: Mapped[str | None] = mapped_column(String(80))
    is_pinned: Mapped[bool] = mapped_column(default=False, server_default="false")

    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # the end date the author was last reminded of; extending the ad moves expires_at, so a new
    # reminder comes before the new end and never twice for the same one
    expiry_notice_for: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # posted by a visitor (null = by the team); every visitor's ad is checked before it appears
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    # what the automatic check noticed when the ad was sent in: the moderator sees it first
    flags: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    moderated_by: Mapped[int | None]
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reject_reason: Mapped[str | None] = mapped_column(String(40))
    reject_note: Mapped[str | None] = mapped_column(Text)
    bumped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    promoted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # paid colour in the lists, until this moment
    highlighted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    photos: Mapped[list["ListingPhoto"]] = relationship(
        back_populates="listing", cascade="all, delete-orphan", order_by="ListingPhoto.sort"
    )

    translations: Mapped[list["ListingTranslation"]] = relationship(
        lazy="raise", cascade="all, delete-orphan", order_by="ListingTranslation.lang"
    )

    @property
    def is_test(self) -> bool:
        """is_test_listing() for an ad already loaded."""
        contact = self.contact or {}
        return all(contact.get(key) == value for key, value in TEST_MARKER.items())

    @property
    def price_per_square_metre(self) -> float | None:
        """Euros per m² of a sale, from the "area" attribute; None where it would mislead: a rent
        (even one priced as a lump sum), "negotiable", or no area given. Cents are kept below €10,
        so a big plot of cheap land shows €0.33 instead of nothing."""
        attributes = self.attributes or {}
        area = attributes.get("area")
        if attributes.get("operation") != "sale" or self.price_period is not None:
            return None
        if self.price is None or self.price_kind != "fixed":
            return None
        if not isinstance(area, int) or isinstance(area, bool) or area <= 0:
            return None
        value = self.price / area
        shown = round(value, 2) if value < 10 else round(value)
        # under half a cent it would read "€0/m²" for land that is not free: better no figure
        return shown or None


class ListingPhoto(Base):
    """A photo of the ad. The file lives on the server; the row keeps its place in the gallery."""

    __tablename__ = "listing_photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    path: Mapped[str] = mapped_column(String(200))
    width: Mapped[int]
    height: Mapped[int]
    size: Mapped[int]
    sort: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    listing: Mapped["Listing"] = relationship(back_populates="photos")


class ListingTranslation(TimestampMixin, Base):
    __tablename__ = "listing_translations"

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"))
    lang: Mapped[str] = mapped_column(String(2))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    requirements: Mapped[str | None] = mapped_column(Text)
    conditions: Mapped[str | None] = mapped_column(Text)
    # without the id; the public URL is /{lang}/{section}/oferta/{slug}-{id}
    slug: Mapped[str] = mapped_column(String(160))
    is_machine: Mapped[bool] = mapped_column(default=False, server_default="false")


def professional_seller() -> ColumnElement[bool]:
    """The one rule for "sold by a business": the team, a partner or an employer posted it, or the
    visitor who posted it runs a firm in our directory whose papers the team has checked (master spec
    1.2, 12.5: professional publishing only with a valid check; taking it back ends it at once). Cards,
    the listing page and the search filter all use this, so the badge and the filter never disagree."""
    firms = select(Company.owner_id).where(shown_publicly(), Company.is_verified)
    return or_(Listing.source != "private", Listing.owner_id.in_(firms))


def owner_still_here() -> ColumnElement[bool]:
    """An ad is shown to visitors only while whoever posted it is still here: the team's own ads have
    no owner; a blocked or deleted owner takes every ad down, closed and expired ones included."""
    return or_(Listing.owner_id.is_(None), Listing.owner_id.in_(working_accounts()))


# Test ads (seed-fake-listings) carry this in `contact`; it is never shown on the site.
TEST_MARKER = {"_loadtest": True}


def is_test_listing() -> ColumnElement[bool]:
    """Test ads may sit on the live site so it can be shown with content, but search engines must never
    see them: no sitemap entry, no card indexed, and they never lift a list page over its threshold."""
    return Listing.contact.contains(TEST_MARKER)


def is_on_offer() -> ColumnElement[bool]:
    """The one rule for "this ad is on offer now", used by the search, its counters and the lists:
    active and not past its end date. The expiry worker closes ads only every few minutes, so the date is
    checked here too; otherwise an ad would be found and counted after it ended."""
    return and_(
        Listing.status == "active",
        or_(Listing.expires_at.is_(None), Listing.expires_at > func.now()),
    )


# an ad that is on, or that was on and finished (its page stays up marked as sold or expired)
PAGE_STATUSES = ("active", "expired", "closed")


def has_public_page() -> ColumnElement[bool]:
    """The one rule for "a visitor can open this ad's page": the page itself, its address in other
    languages and redirects (the resolver), and the cheap state check the web proxy makes."""
    return and_(Listing.status.in_(PAGE_STATUSES), owner_still_here())
