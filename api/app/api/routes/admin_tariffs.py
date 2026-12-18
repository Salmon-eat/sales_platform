"""Tariffs in the admin: plans, promotions and services, free periods, promo codes, commissions and
plans given by hand.

Anyone on the staff may look; only an admin changes money. Every change lands in the action journal
by itself (app.services.audit), which is the history of price changes. Changing a price never
touches what was already ordered or given: orders and subscriptions keep their own copy.
"""

import re
from datetime import date, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep, require_admin, require_staff
from app.models import Commission, Plan, Product, PromoCode, StartOffer, User
from app.models.i18n import LANGS
from app.models.tariff import (
    KEY_PATTERN,
    MAX_FEATURES,
    PLAN_ACTIONS,
    PLAN_LINES,
    PLAN_PERIODS,
    PRODUCT_EFFECTS,
    PRODUCT_KINDS,
    PRODUCT_UNITS,
    PROMO_CODE_PATTERN,
)
from app.schemas.common import Lang
from app.services import subscriptions

router = APIRouter(prefix="/admin", tags=["admin: tariffs"])

Staff = Annotated[User, Depends(require_staff)]
Admin = Annotated[User, Depends(require_admin)]

Line = Literal[PLAN_LINES]  # type: ignore[valid-type]
Period = Literal[PLAN_PERIODS]  # type: ignore[valid-type]
Action = Literal[PLAN_ACTIONS]  # type: ignore[valid-type]
Kind = Literal[PRODUCT_KINDS]  # type: ignore[valid-type]
Unit = Literal[PRODUCT_UNITS]  # type: ignore[valid-type]
Effect = Literal[PRODUCT_EFFECTS]  # type: ignore[valid-type]
Money = Annotated[int, Field(ge=0, le=100_000_000)]


def _texts(value: dict[str, str] | None, *, max_len: int, required: bool) -> dict[str, str] | None:
    """Translations: known languages only, trimmed, empty ones dropped; Spanish is the fallback, so a
    name must have it."""
    if value is None:
        return None
    unknown = set(value) - set(LANGS)
    if unknown:
        raise ValueError(f"unknown languages: {sorted(unknown)}")
    clean = {k: v.strip() for k, v in value.items() if isinstance(v, str) and v.strip()}
    if any(len(v) > max_len for v in clean.values()):
        raise ValueError("too long")
    if required and "es" not in clean:
        raise ValueError("a Spanish text is required")
    return clean


class _Translated(BaseModel):
    @field_validator("name", check_fields=False)
    @classmethod
    def _name(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        return _texts(value, max_len=120, required=True)


class _Featured(_Translated):
    @field_validator("features", check_fields=False)
    @classmethod
    def _features(cls, value: list[dict[str, str]] | None) -> list[dict[str, str]] | None:
        if value is None:
            return None
        if len(value) > MAX_FEATURES:
            raise ValueError("too many features")
        # an all-empty line is dropped; a line with any text must have it in Spanish too
        cleaned = [_texts(f, max_len=160, required=False) or {} for f in value]
        cleaned = [f for f in cleaned if f]
        if any("es" not in f for f in cleaned):
            raise ValueError("a Spanish text is required")
        return cleaned


async def _commit_unique(session: AsyncSession, what: str) -> None:
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"{what}_exists") from exc


def _patch(row: Any, body: BaseModel) -> None:
    """Only what was sent; a null for a column that may not be empty means "leave it"."""
    columns = row.__table__.columns
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is None and not columns[field].nullable:
            continue
        setattr(row, field, value)


# ---------------------------------------------------------------------------- plans


class PlanIn(_Featured):
    key: str = Field(pattern=KEY_PATTERN)
    line: Line
    name: dict[str, str]
    price: Money | None = None
    period: Period | None = None
    max_ads: Annotated[int, Field(gt=0, le=100_000)] | None = None
    features: list[dict[str, str]] = []
    highlighted: bool = False
    action: Action = "choose"
    active: bool = True
    sort: Annotated[int, Field(ge=0, le=10_000)] = 0


class PlanPatch(_Featured):
    # the key never changes: subscriptions and the site refer to it
    line: Line | None = None
    name: dict[str, str] | None = None
    price: Money | None = None
    period: Period | None = None
    max_ads: Annotated[int, Field(gt=0, le=100_000)] | None = None
    features: list[dict[str, str]] | None = None
    highlighted: bool | None = None
    action: Action | None = None
    active: bool | None = None
    sort: Annotated[int, Field(ge=0, le=10_000)] | None = None


class PlanOut(BaseModel):
    id: int
    key: str
    line: str
    name: dict[str, str]
    price: int | None
    period: str | None
    max_ads: int | None
    features: list[dict[str, str]]
    highlighted: bool
    action: str
    active: bool
    sort: int
    created_at: datetime
    updated_at: datetime


@router.get("/plans", response_model=list[PlanOut])
async def list_plans(session: SessionDep, user: Staff) -> list[Plan]:
    return list(await session.scalars(select(Plan).order_by(Plan.line, Plan.sort, Plan.id)))


@router.post("/plans", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
async def create_plan(body: PlanIn, session: SessionDep, user: Admin) -> Plan:
    plan = Plan(**body.model_dump())
    session.add(plan)
    await _commit_unique(session, "plan")
    await session.refresh(plan)
    return plan


@router.patch("/plans/{plan_id}", response_model=PlanOut)
async def update_plan(plan_id: int, body: PlanPatch, session: SessionDep, user: Admin) -> Plan:
    plan = await session.get(Plan, plan_id)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    _patch(plan, body)
    await session.commit()
    await session.refresh(plan)
    return plan


# ---------------------------------------------------------------------------- promotions and services


class ProductIn(_Translated):
    key: str = Field(pattern=KEY_PATTERN)
    kind: Kind
    name: dict[str, str]
    price: Money | None = None
    price_to: Money | None = None
    unit: Unit | None = None
    days: Annotated[int, Field(ge=0, le=365)] = 0
    effect: Effect | None = None
    active: bool = True
    sort: Annotated[int, Field(ge=0, le=10_000)] = 0

    @model_validator(mode="after")
    def _promotion_is_buyable(self) -> "ProductIn":
        if self.kind == "promotion" and (self.price is None or self.effect is None):
            raise ValueError("a promotion needs a price and an effect")
        return self


class ProductPatch(_Translated):
    # neither the key nor the kind changes: old orders refer to them
    name: dict[str, str] | None = None
    price: Money | None = None
    price_to: Money | None = None
    unit: Unit | None = None
    days: Annotated[int, Field(ge=0, le=365)] | None = None
    effect: Effect | None = None
    active: bool | None = None
    sort: Annotated[int, Field(ge=0, le=10_000)] | None = None


class ProductOut(BaseModel):
    id: int
    key: str
    kind: str
    name: dict[str, str]
    price: int | None
    price_to: int | None
    unit: str | None
    days: int
    effect: str | None
    target: str
    active: bool
    sort: int
    created_at: datetime
    updated_at: datetime


@router.get("/products", response_model=list[ProductOut])
async def list_products(session: SessionDep, user: Staff) -> list[Product]:
    return list(await session.scalars(select(Product).order_by(Product.kind, Product.sort, Product.id)))


@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def create_product(body: ProductIn, session: SessionDep, user: Admin) -> Product:
    product = Product(**body.model_dump())
    session.add(product)
    await _commit_unique(session, "product")
    await session.refresh(product)
    return product


@router.patch("/products/{product_id}", response_model=ProductOut)
async def update_product(product_id: int, body: ProductPatch, session: SessionDep, user: Admin) -> Product:
    product = await session.get(Product, product_id)
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    _patch(product, body)
    if product.kind == "promotion" and (product.price is None or product.effect is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "promotion_needs_price_and_effect")
    if product.price_to is not None and product.price_to < (product.price or 0):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "price_range")
    await session.commit()
    await session.refresh(product)
    return product


# ---------------------------------------------------------------------------- free periods


class StartOfferIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    starts_on: date
    ends_on: date | None = None
    base_free: bool = True
    paid_promotion: bool = True
    active: bool = True

    @model_validator(mode="after")
    def _dates(self) -> "StartOfferIn":
        if self.ends_on is not None and self.ends_on < self.starts_on:
            raise ValueError("ends before it starts")
        return self


class StartOfferPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=120)
    starts_on: date | None = None
    ends_on: date | None = None
    base_free: bool | None = None
    paid_promotion: bool | None = None
    active: bool | None = None


class StartOfferOut(BaseModel):
    id: int
    name: str
    starts_on: date
    ends_on: date | None
    base_free: bool
    paid_promotion: bool
    active: bool
    created_at: datetime
    updated_at: datetime


@router.get("/start-offers", response_model=list[StartOfferOut])
async def list_start_offers(session: SessionDep, user: Staff) -> list[StartOffer]:
    return list(
        await session.scalars(select(StartOffer).order_by(StartOffer.starts_on.desc(), StartOffer.id.desc()))
    )


@router.post("/start-offers", response_model=StartOfferOut, status_code=status.HTTP_201_CREATED)
async def create_start_offer(body: StartOfferIn, session: SessionDep, user: Admin) -> StartOffer:
    offer = StartOffer(**body.model_dump())
    session.add(offer)
    await session.commit()
    await session.refresh(offer)
    return offer


@router.patch("/start-offers/{offer_id}", response_model=StartOfferOut)
async def update_start_offer(
    offer_id: int, body: StartOfferPatch, session: SessionDep, user: Admin
) -> StartOffer:
    offer = await session.get(StartOffer, offer_id)
    if offer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    _patch(offer, body)
    if offer.ends_on is not None and offer.ends_on < offer.starts_on:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "dates")
    await session.commit()
    await session.refresh(offer)
    return offer


# ---------------------------------------------------------------------------- promo codes


class PromoCodeIn(BaseModel):
    code: str = Field(min_length=3, max_length=30)
    percent: Annotated[int, Field(ge=1, le=100)] | None = None
    amount: Annotated[int, Field(gt=0, le=100_000_000)] | None = None
    products: list[str] = Field(default_factory=list, max_length=50)
    starts_on: date | None = None
    ends_on: date | None = None
    max_uses: Annotated[int, Field(gt=0)] | None = None
    active: bool = True

    @field_validator("code")
    @classmethod
    def _code(cls, value: str) -> str:
        code = value.strip().upper()
        if not re.fullmatch(PROMO_CODE_PATTERN, code):
            raise ValueError("letters, digits and dashes only")
        return code

    @model_validator(mode="after")
    def _one_discount(self) -> "PromoCodeIn":
        if (self.percent is None) == (self.amount is None):
            raise ValueError("either a percent or an amount")
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValueError("ends before it starts")
        return self


class PromoCodePatch(BaseModel):
    # the code itself and its discount stay as they were given out; make a new code instead
    products: list[str] | None = Field(None, max_length=50)
    starts_on: date | None = None
    ends_on: date | None = None
    max_uses: Annotated[int, Field(gt=0)] | None = None
    active: bool | None = None


class PromoCodeOut(BaseModel):
    id: int
    code: str
    percent: int | None
    amount: int | None
    products: list[str]
    starts_on: date | None
    ends_on: date | None
    max_uses: int | None
    uses: int
    active: bool
    created_at: datetime


async def _known_promotions(session: AsyncSession, keys: list[str]) -> list[str]:
    if not keys:
        return []
    known = set(
        await session.scalars(select(Product.key).where(Product.key.in_(keys), Product.kind == "promotion"))
    )
    if set(keys) - known:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown_product")
    return sorted(set(keys))


@router.get("/promo-codes", response_model=list[PromoCodeOut])
async def list_promo_codes(session: SessionDep, user: Staff) -> list[PromoCode]:
    return list(
        await session.scalars(select(PromoCode).order_by(PromoCode.created_at.desc(), PromoCode.id.desc()))
    )


@router.post("/promo-codes", response_model=PromoCodeOut, status_code=status.HTTP_201_CREATED)
async def create_promo_code(body: PromoCodeIn, session: SessionDep, user: Admin) -> PromoCode:
    data = body.model_dump()
    data["products"] = await _known_promotions(session, body.products)
    code = PromoCode(**data)
    session.add(code)
    await _commit_unique(session, "promo_code")
    await session.refresh(code)
    return code


@router.patch("/promo-codes/{code_id}", response_model=PromoCodeOut)
async def update_promo_code(
    code_id: int, body: PromoCodePatch, session: SessionDep, user: Admin
) -> PromoCode:
    code = await session.get(PromoCode, code_id)
    if code is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    if body.products is not None:
        body.products = await _known_promotions(session, body.products)
    _patch(code, body)
    if code.starts_on and code.ends_on and code.ends_on < code.starts_on:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "dates")
    await session.commit()
    await session.refresh(code)
    return code


# ---------------------------------------------------------------------------- commissions


class CommissionPatch(BaseModel):
    percent_min: Annotated[int, Field(ge=0, le=10_000)] | None = None
    percent_max: Annotated[int, Field(ge=0, le=10_000)] | None = None
    fixed_from: Money | None = None
    enabled: bool | None = None


class CommissionOut(BaseModel):
    key: str
    percent_min: int | None
    percent_max: int | None
    fixed_from: int | None
    enabled: bool
    updated_at: datetime


@router.get("/commissions", response_model=list[CommissionOut])
async def list_commissions(session: SessionDep, user: Staff) -> list[Commission]:
    return list(await session.scalars(select(Commission).order_by(Commission.key)))


@router.patch("/commissions/{key}", response_model=CommissionOut)
async def update_commission(key: str, body: CommissionPatch, session: SessionDep, user: Admin) -> Commission:
    row = await session.get(Commission, key)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    _patch(row, body)
    if row.percent_min is not None and row.percent_max is not None and row.percent_max < row.percent_min:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "percent_range")
    await session.commit()
    await session.refresh(row)
    return row


# ---------------------------------------------------------------------------- plans given by hand


class SubscriptionIn(BaseModel):
    email: str | None = Field(None, max_length=254)
    company_id: int | None = None
    plan_key: str = Field(pattern=KEY_PATTERN)
    months: Annotated[int, Field(ge=1, le=24)]
    starts_on: date | None = None
    note: str | None = Field(None, max_length=200)


@router.get("/subscriptions")
async def list_subscriptions(
    session: SessionDep,
    user: Staff,
    state: Annotated[Literal["active", "expired", "cancelled"] | None, Query(alias="status")] = None,
    lang: Lang = "uk",
) -> list[dict[str, Any]]:
    rows = await subscriptions.listing(session, state)
    return await subscriptions.as_dicts(session, rows, lang)


@router.post("/subscriptions", status_code=status.HTTP_201_CREATED)
async def create_subscription(body: SubscriptionIn, session: SessionDep, user: Admin) -> dict[str, Any]:
    row = await subscriptions.assign(
        session,
        user,
        plan_key=body.plan_key,
        months=body.months,
        email=body.email,
        company_id=body.company_id,
        note=body.note,
        starts_on=body.starts_on,
    )
    return await subscriptions.as_dict(session, row)


@router.post("/subscriptions/{subscription_id}/cancel")
async def cancel_subscription(subscription_id: int, session: SessionDep, user: Admin) -> dict[str, Any]:
    row = await subscriptions.cancel(session, subscription_id)
    return await subscriptions.as_dict(session, row)
