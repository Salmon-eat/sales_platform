"""The price list: plans, paid promotions, the team's services and the free start period.

Prices live in tables the admin edits (see app.models.tariff); this module only reads them and
works out what a promo code takes off. Amounts are in cents, never a float.
"""

from datetime import UTC, date, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Plan, Product, PromoCode, StartOffer
from app.models.i18n import tr

CURRENCY = "EUR"


def today() -> date:
    return datetime.now(UTC).date()


async def get(session: AsyncSession, key: str) -> Product:
    """A promotion that can be bought now; anything else is unknown to a buyer."""
    product = await session.scalar(
        select(Product).where(Product.key == key, Product.kind == "promotion", Product.active)
    )
    if product is None:
        raise KeyError(key)
    return product


async def by_key(session: AsyncSession, key: str) -> Product | None:
    """Any product, switched off or not: an old order still needs to know what it bought."""
    return await session.scalar(select(Product).where(Product.key == key))


async def promotions(session: AsyncSession) -> list[Product]:
    rows = await session.scalars(
        select(Product).where(Product.kind == "promotion", Product.active).order_by(Product.sort, Product.id)
    )
    return list(rows.all())


async def services(session: AsyncSession) -> list[Product]:
    rows = await session.scalars(
        select(Product).where(Product.kind == "service", Product.active).order_by(Product.sort, Product.id)
    )
    return list(rows.all())


async def current_start_offer(session: AsyncSession, on: date | None = None) -> StartOffer | None:
    """The free period running on that day; if two overlap, the one that started last."""
    on = on or today()
    return await session.scalar(
        select(StartOffer)
        .where(
            StartOffer.active,
            StartOffer.starts_on <= on,
            (StartOffer.ends_on.is_(None)) | (StartOffer.ends_on >= on),
        )
        .order_by(StartOffer.starts_on.desc(), StartOffer.id.desc())
        .limit(1)
    )


def promotion_out(product: Product, lang: str) -> dict[str, Any]:
    return {
        "key": product.key,
        "name": tr(product.name, lang),
        "price": product.price,
        "days": product.days,
        "effect": product.effect,
        "target": product.target,
    }


async def price_list(session: AsyncSession, lang: str) -> list[dict[str, Any]]:
    """What the promote buttons offer."""
    return [
        {
            "key": p.key,
            "name": tr(p.name, lang),
            "amount": p.price,
            "currency": CURRENCY,
            "days": p.days,
            "target": p.target,
        }
        for p in await promotions(session)
    ]


async def tariffs(session: AsyncSession, lang: str) -> dict[str, Any]:
    """Everything the two tariffs pages show, in the visitor's language."""
    plans = (
        await session.scalars(select(Plan).where(Plan.active).order_by(Plan.line, Plan.sort, Plan.id))
    ).all()
    offer = await current_start_offer(session)
    return {
        "currency": CURRENCY,
        "start_offer": None
        if offer is None
        else {
            "starts_on": offer.starts_on.isoformat(),
            "ends_on": offer.ends_on.isoformat() if offer.ends_on else None,
            "base_free": offer.base_free,
            "paid_promotion": offer.paid_promotion,
        },
        "plans": [
            {
                "key": p.key,
                "line": p.line,
                "name": tr(p.name, lang),
                "price": p.price,
                "period": p.period,
                "max_ads": p.max_ads,
                "features": [text for text in (tr(f, lang) for f in p.features or []) if text],
                "highlighted": p.highlighted,
                "action": p.action,
            }
            for p in plans
        ],
        "promotions": [promotion_out(p, lang) for p in await promotions(session)],
        "services": [
            {"key": s.key, "name": tr(s.name, lang), "price": s.price, "price_to": s.price_to, "unit": s.unit}
            for s in await services(session)
        ],
    }


# ---------------------------------------------------------------------------- promo codes


def normalize_code(code: str) -> str:
    return code.strip().upper()


def discounted(price: int, code: PromoCode) -> int:
    """The price after the code; never below zero, always whole cents (rounded in the buyer's favour)."""
    if code.percent is not None:
        return max(0, price - (price * code.percent + 99) // 100)
    return max(0, price - (code.amount or 0))


async def check_promo_code(
    session: AsyncSession, raw: str, product: Product, on: date | None = None
) -> PromoCode:
    """The code, if it may be used for this product today; otherwise a clear reason why not."""
    on = on or today()
    code = await session.scalar(select(PromoCode).where(PromoCode.code == normalize_code(raw)))
    if code is None or not code.active:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown_promo_code")
    if (code.starts_on and code.starts_on > on) or (code.ends_on and code.ends_on < on):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "promo_code_expired")
    if code.max_uses is not None and code.uses >= code.max_uses:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "promo_code_used_up")
    if code.products and product.key not in code.products:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "promo_code_not_for_product")
    return code
