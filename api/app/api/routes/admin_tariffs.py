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
from app.models import Commission, Plan, PriceChange, Product, PromoCode, StartOffer, User
from app.models.i18n import LANGS
from app.models.tariff import (
    KEY_PATTERN,
    MAX_FEATURES,
    PLAN_ACTIONS,
    PLAN_LINES,
    PLAN_PERIODS,
    PRICE_HISTORY_FIELDS,
    PRODUCT_EFFECTS,
    PRODUCT_KINDS,
    PRODUCT_UNITS,
    PROMO_CODE_PATTERN,
    product_problem,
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


UNIQUE_VIOLATION = "23505"


def _is_unique_violation(exc: IntegrityError) -> bool:
    return (getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)) == UNIQUE_VIOLATION


async def _flush_unique(session: AsyncSession, what: str) -> None:
    """Write a new row; a key or code already taken is "<what>_exists", any other refusal is not."""
    try:
        await session.flush()
    except IntegrityError as exc:
        await session.rollback()
        if _is_unique_violation(exc):
            raise HTTPException(status.HTTP_409_CONFLICT, f"{what}_exists") from exc
        raise


async def _locked(session: AsyncSession, model: Any, row_id: int) -> Any:
    """The row, read fresh and locked until the commit: two edits at once then record the price each
    one really changed from (200 -> 300 after 100 -> 200, never 100 -> 300 twice)."""
    return await session.scalar(
        select(model).where(model.id == row_id).with_for_update().execution_options(populate_existing=True)
    )


def _prices(row: Any) -> dict[str, Any]:
    return {f: getattr(row, f) for f in PRICE_HISTORY_FIELDS if hasattr(row, f)}


def _as_text(value: Any) -> str | None:
    return None if value is None else str(value)


def _record_prices(session: AsyncSession, entity: str, row: Any, before: dict[str, Any], user: User) -> None:
    """One history row per price field that changed (all set fields, for a new row)."""
    session.add_all(
        PriceChange(
            entity=entity,
            entity_id=row.id,
            field=field,
            old_value=_as_text(before.get(field)),
            new_value=_as_text(value),
            changed_by=user.id,
        )
        for field, value in _prices(row).items()
        if before.get(field) != value
    )


def _check_product(product: Product, changes: dict[str, Any] | None = None) -> None:
    """The product as it would be after the changes; checked before anything is written."""
    after = {f: getattr(product, f) for f in ("kind", "price", "price_to", "effect", "days")}
    columns = Product.__table__.columns
    # the same rule as _patch: a null for a column that may not be empty leaves it as it is
    after.update(
        {k: v for k, v in (changes or {}).items() if k in after and (v is not None or columns[k].nullable)}
    )
    problem = product_problem(
        after["kind"], after["price"], after["price_to"], after["effect"], after["days"]
    )
    if problem:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, problem)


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
    await _flush_unique(session, "plan")
    _record_prices(session, "plan", plan, {}, user)
    await session.commit()
    await session.refresh(plan)
    return plan


@router.patch("/plans/{plan_id}", response_model=PlanOut)
async def update_plan(plan_id: int, body: PlanPatch, session: SessionDep, user: Admin) -> Plan:
    plan = await _locked(session, Plan, plan_id)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    before = _prices(plan)
    _patch(plan, body)
    _record_prices(session, "plan", plan, before, user)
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
    _check_product(product)
    session.add(product)
    await _flush_unique(session, "product")
    _record_prices(session, "product", product, {}, user)
    await session.commit()
    await session.refresh(product)
    return product


@router.patch("/products/{product_id}", response_model=ProductOut)
async def update_product(product_id: int, body: ProductPatch, session: SessionDep, user: Admin) -> Product:
    product = await _locked(session, Product, product_id)
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    _check_product(product, body.model_dump(exclude_unset=True))
    before = _prices(product)
    _patch(product, body)
    _record_prices(session, "product", product, before, user)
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
    await _flush_unique(session, "promo_code")
    await session.commit()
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


# ---------------------------------------------------------------------------- price history


class PriceChangeOut(BaseModel):
    id: int
    entity: str
    entity_id: int
    field: str
    old_value: str | None
    new_value: str | None
    changed_by: int | None
    changed_at: datetime


@router.get("/price-changes", response_model=list[PriceChangeOut])
async def price_changes(
    session: SessionDep,
    user: Staff,
    entity: Literal["plan", "product"] | None = None,
    entity_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
) -> list[PriceChange]:
    """Who changed which price, when, from what to what; newest first."""
    query = select(PriceChange)
    if entity:
        query = query.where(PriceChange.entity == entity)
    if entity_id is not None:
        query = query.where(PriceChange.entity_id == entity_id)
    rows = await session.scalars(
        query.order_by(PriceChange.changed_at.desc(), PriceChange.id.desc()).limit(limit)
    )
    return list(rows)
