"""What Citobazar sells and for how much: plans, paid extras, the free start period, promo codes,
commission settings and plans given to someone.

Prices live here rather than in code so the team changes them in the admin without a programmer.
An order and a subscription copy the price they were made at, so a later change never rewrites them.
Money is in cents, never a float.
"""

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


def _in(values: tuple[str, ...]) -> str:
    return ", ".join(f"'{v}'" for v in values)


PLAN_LINES = ("citobazar", "pro")
PLAN_PERIODS = ("month", "year", "once")
# what the plan's button does: post an ad, pick the plan (paid plans; "soon" until payments open),
# leave a request for the PRO team, ask for an individual offer
PLAN_ACTIONS = ("post", "choose", "request", "quote")
PRODUCT_KINDS = ("promotion", "service")
PRODUCT_UNITS = ("hire", "month", "once")
# what a paid promotion does once paid; the code that switches it on knows exactly these
PRODUCT_EFFECTS = ("bump", "highlight", "top", "company_top")
SUBSCRIPTION_STATUSES = ("active", "cancelled")
COMMISSION_KEYS = ("parts_sale", "service_order", "auction_done", "auction_listing")
# one length for every plan and product key: an order stores the key too (orders.product)
KEY_MAX = 30
KEY_PATTERN = rf"^[a-z0-9_]{{2,{KEY_MAX}}}$"
PROMO_CODE_PATTERN = r"^[A-Z0-9-]{3,30}$"
MAX_FEATURES = 12


# a promotion that lasts: it must last at least a day (a bump is instant)
LASTING_EFFECTS = ("highlight", "top", "company_top")
PRICE_HISTORY_FIELDS = ("price", "price_to", "period", "days", "max_ads")


def product_problem(
    kind: str, price: int | None, price_to: int | None, effect: str | None, days: int
) -> str | None:
    """Why a product cannot be saved as it is, or None. One rule for creating and for editing, and
    the same rules as the table's CHECK constraints, so a bad edit is a 422, never a database error."""
    if price_to is not None and price_to < (price or 0):
        return "price_range"
    if kind == "service" and effect is not None:
        # a service is agreed with the team; nothing is switched on by paying for it on the site
        return "service_has_no_effect"
    if kind == "promotion" and (price is None or effect is None):
        return "promotion_needs_price_and_effect"
    if effect in LASTING_EFFECTS and days < 1:
        return "promotion_needs_days"
    return None


def effect_target(effect: str | None) -> str:
    """What a promotion attaches to: a firm's page or an ad."""
    return "company" if effect == "company_top" else "listing"


class Plan(TimestampMixin, Base):
    """A plan on the tariffs pages: Citobazar's own (publishing ads) or Citobazar PRO (the team's
    business services). Never deleted, only switched off, so old subscriptions keep their plan."""

    __tablename__ = "plans"
    __table_args__ = (
        CheckConstraint(f"line IN ({_in(PLAN_LINES)})", name="line"),
        CheckConstraint(f"period IS NULL OR period IN ({_in(PLAN_PERIODS)})", name="period"),
        CheckConstraint(f"action IN ({_in(PLAN_ACTIONS)})", name="action"),
        CheckConstraint("price IS NULL OR price >= 0", name="price"),
        CheckConstraint("max_ads IS NULL OR max_ads > 0", name="max_ads"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(KEY_MAX), unique=True)
    line: Mapped[str] = mapped_column(String(20))
    name: Mapped[dict[str, str]] = mapped_column(JSONB)
    # null: an individual price, agreed with the team
    price: Mapped[int | None] = mapped_column(Integer)
    period: Mapped[str | None] = mapped_column(String(10))
    max_ads: Mapped[int | None] = mapped_column(Integer)
    # each feature is {lang: text}
    features: Mapped[list[dict[str, str]]] = mapped_column(JSONB, default=list, server_default="[]")
    highlighted: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    action: Mapped[str] = mapped_column(String(10), default="choose", server_default="choose")
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    sort: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")


class Product(TimestampMixin, Base):
    """A paid extra for an ad or a firm (promotion), or one of the team's services with a price range
    (service). Promotions are bought on the site; services are agreed with the team."""

    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint(f"kind IN ({_in(PRODUCT_KINDS)})", name="kind"),
        CheckConstraint(f"unit IS NULL OR unit IN ({_in(PRODUCT_UNITS)})", name="unit"),
        CheckConstraint(f"effect IS NULL OR effect IN ({_in(PRODUCT_EFFECTS)})", name="effect"),
        CheckConstraint("price IS NULL OR price >= 0", name="price"),
        CheckConstraint("price_to IS NULL OR price_to >= coalesce(price, 0)", name="price_to"),
        CheckConstraint("days >= 0", name="days"),
        # a promotion is bought on the site, so it needs a price and something to switch on
        CheckConstraint(
            "kind <> 'promotion' OR (price IS NOT NULL AND effect IS NOT NULL)", name="promotion"
        ),
        CheckConstraint("effect IS NULL OR effect = 'bump' OR days >= 1", name="lasting"),
        CheckConstraint("kind <> 'service' OR effect IS NULL", name="service_effect"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(KEY_MAX), unique=True)
    kind: Mapped[str] = mapped_column(String(20))
    name: Mapped[dict[str, str]] = mapped_column(JSONB)
    price: Mapped[int | None] = mapped_column(Integer)
    price_to: Mapped[int | None] = mapped_column(Integer)
    unit: Mapped[str | None] = mapped_column(String(10))
    days: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    effect: Mapped[str | None] = mapped_column(String(20))
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    sort: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")

    @property
    def target(self) -> str:
        return effect_target(self.effect)


class StartOffer(TimestampMixin, Base):
    """A free period, such as the first three months when basic ads cost nothing."""

    __tablename__ = "start_offers"
    __table_args__ = (CheckConstraint("ends_on IS NULL OR ends_on >= starts_on", name="dates"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    starts_on: Mapped[date] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    base_free: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    paid_promotion: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class PromoCode(Base):
    """A discount code for paid promotions: a percentage or a fixed amount off."""

    __tablename__ = "promo_codes"
    __table_args__ = (
        CheckConstraint("(percent IS NULL) <> (amount IS NULL)", name="one_discount"),
        CheckConstraint("percent IS NULL OR percent BETWEEN 1 AND 100", name="percent"),
        CheckConstraint("amount IS NULL OR amount > 0", name="amount"),
        CheckConstraint("max_uses IS NULL OR max_uses > 0", name="max_uses"),
        CheckConstraint("uses >= 0", name="uses"),
        CheckConstraint("code = upper(code)", name="upper"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True)
    percent: Mapped[int | None] = mapped_column(SmallInteger)
    amount: Mapped[int | None] = mapped_column(Integer)
    # product keys it works for; empty: every promotion
    products: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    starts_on: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    max_uses: Mapped[int | None] = mapped_column(Integer)
    uses: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Commission(Base):
    """The commission settings from the client's spec. Stored only: nothing charges a commission
    while they are off, and at launch they all are."""

    __tablename__ = "commissions"
    __table_args__ = (
        CheckConstraint(f"key IN ({_in(COMMISSION_KEYS)})", name="key"),
        CheckConstraint("percent_min IS NULL OR percent_min BETWEEN 0 AND 10000", name="percent_min"),
        CheckConstraint("percent_max IS NULL OR percent_max >= coalesce(percent_min, 0)", name="percent_max"),
        CheckConstraint("fixed_from IS NULL OR fixed_from >= 0", name="fixed_from"),
    )

    key: Mapped[str] = mapped_column(String(30), primary_key=True)
    # basis points: 500 = 5 %
    percent_min: Mapped[int | None] = mapped_column(Integer)
    percent_max: Mapped[int | None] = mapped_column(Integer)
    fixed_from: Mapped[int | None] = mapped_column(Integer)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Subscription(Base):
    """A plan given to a person or a firm. For now only the team assigns one, by hand; nothing renews
    or charges by itself. "Expired" is not stored: an active one past its end date reads as expired."""

    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint("(user_id IS NULL) <> (company_id IS NULL)", name="one_owner"),
        CheckConstraint(f"status IN ({_in(SUBSCRIPTION_STATUSES)})", name="status"),
        CheckConstraint("ends_on >= starts_on", name="dates"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"))
    # what the plan cost when it was given; a later price change does not touch it
    price: Mapped[int | None] = mapped_column(Integer)
    period: Mapped[str | None] = mapped_column(String(10))
    starts_on: Mapped[date] = mapped_column(Date)
    ends_on: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="active", server_default="active")
    provider: Mapped[str] = mapped_column(String(20), default="manual", server_default="manual")
    note: Mapped[str | None] = mapped_column(String(200))
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    def state(self, today: date) -> str:
        if self.status == "active" and self.ends_on < today:
            return "expired"
        return self.status


class PriceChange(Base):
    """One changed price field of a plan or a product: who, when, from what to what. Append-only
    (a database trigger refuses updates and deletes), like the action journal; no foreign keys, so
    the history outlives the people and rows it names. Values are text: a period is a word."""

    __tablename__ = "tariff_price_changes"
    __table_args__ = (
        CheckConstraint("entity IN ('plan', 'product')", name="entity"),
        CheckConstraint(f"field IN ({_in(PRICE_HISTORY_FIELDS)})", name="field"),
        Index("ix_tariff_price_changes_entity", "entity", "entity_id", "changed_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    entity: Mapped[str] = mapped_column(String(10))
    entity_id: Mapped[int]
    field: Mapped[str] = mapped_column(String(20))
    old_value: Mapped[str | None] = mapped_column(String(30))
    new_value: Mapped[str | None] = mapped_column(String(30))
    changed_by: Mapped[int | None]
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
