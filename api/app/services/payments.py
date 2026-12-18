"""Paying for an extra, and switching it on once the money is there.

Two ways in: a card through Stripe, or the team marking a transfer as received. Both end in
`mark_paid`, the only function that switches anything on, and only once.

Stripe is called over plain HTTPS: one endpoint to open a checkout page, one signature to check when
it calls back. That is less to keep up to date than a whole SDK.
"""

import hashlib
import hmac
import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Company, Listing, Order, PromoCode, User
from app.services import event_notices, pricing

log = logging.getLogger("bazarcito.payments")

STRIPE_API = "https://api.stripe.com/v1/checkout/sessions"
TIMEOUT = 15
# a callback older than this is not worth trusting
WEBHOOK_TOLERANCE = 300
# an order nobody paid within a day is given up, and the promo code use it held comes back
STALE_AFTER = timedelta(hours=24)
# a card page lives an hour (Stripe allows 30 min to 24 h) and is only opened for an order younger
# than 22 hours, so no card page can still be paid once the order is given up at 24 hours
CHECKOUT_LIFETIME = timedelta(hours=1)
CHECKOUT_MAX_AGE = timedelta(hours=22)


async def create(
    session: AsyncSession, user: User, product_key: str, target_id: int, promo_code: str | None = None
) -> Order:
    """An order is written down first; nothing is switched on until it is paid. A promo code keeps a
    use for the order from the start, so a limited code is never given out more times than allowed; a
    code that takes the whole price makes the order paid at once, with nothing charged."""
    try:
        product = await pricing.get(session, product_key)
    except KeyError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown_product") from exc

    listing_id = company_id = None
    if product.target == "listing":
        listing = await session.get(Listing, target_id)
        if listing is None or listing.owner_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
        if listing.status != "active":
            # don't take money for promoting an ad that is not visible
            raise HTTPException(status.HTTP_409_CONFLICT, "listing_not_active")
        listing_id = listing.id
    else:
        company = await session.get(Company, target_id)
        if company is None or company.owner_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
        if company.status != "active":
            raise HTTPException(status.HTTP_409_CONFLICT, "company_not_active")
        company_id = company.id

    amount = product.price or 0
    code = None
    if promo_code and promo_code.strip():
        code = await pricing.check_promo_code(session, promo_code, product)
        await _reserve(session, code.id)
        amount = pricing.discounted(amount, code)

    order = Order(
        user_id=user.id,
        listing_id=listing_id,
        company_id=company_id,
        product=product.key,
        effect=product.effect,
        days=product.days,
        amount=amount,
        currency=pricing.CURRENCY,
        promo_code_id=code.id if code else None,
    )
    session.add(order)
    await session.flush()
    if amount == 0:
        # one transaction: the code's use and the paid order exist together or not at all
        await _settle(session, order, "promo", code.code if code else None)
    await session.commit()
    await session.refresh(order)
    return order


async def _reserve(session: AsyncSession, code_id: int) -> None:
    """Take one use of a code in a single statement, so two buyers at once can't both take the last."""
    taken = await session.scalar(
        update(PromoCode)
        .where(
            PromoCode.id == code_id,
            PromoCode.active,
            or_(PromoCode.max_uses.is_(None), PromoCode.uses < PromoCode.max_uses),
        )
        .values(uses=PromoCode.uses + 1)
        .returning(PromoCode.id)
        .execution_options(synchronize_session=False)
    )
    if taken is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "promo_code_used_up")


async def _release(session: AsyncSession, code_ids: list[int]) -> None:
    """Give back the uses unpaid orders held, one statement for all codes, never below zero."""
    counts = Counter(i for i in code_ids if i)
    if not counts:
        return
    await session.execute(
        update(PromoCode)
        .where(PromoCode.id.in_(counts))
        .values(uses=func.greatest(PromoCode.uses - case(dict(counts), value=PromoCode.id, else_=0), 0))
        .execution_options(synchronize_session=False)
    )


async def mark_paid(
    session: AsyncSession, order: Order, provider: str, reference: str | None = None
) -> Order:
    """The one place where anything is switched on, and only the first time: the order row is locked,
    so two callbacks for the same payment at once switch it on once."""
    locked = await session.scalar(
        select(Order)
        .where(Order.id == order.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if locked is None or locked.applied_at is not None:
        await session.commit()  # releases the lock
        return locked or order
    await _settle(session, locked, provider, reference)
    await session.commit()
    await session.refresh(locked)
    return locked


async def _settle(session: AsyncSession, order: Order, provider: str, reference: str | None) -> None:
    """Paid and switched on, without committing; the caller holds the order row."""
    now = datetime.now(UTC)
    if order.status == "cancelled" and order.promo_code_id:
        # paid after all (a late card payment): it takes its use of the code again, whatever the limit,
        # because the money is in
        await session.execute(
            update(PromoCode)
            .where(PromoCode.id == order.promo_code_id)
            .values(uses=PromoCode.uses + 1)
            .execution_options(synchronize_session=False)
        )
    order.status, order.provider, order.provider_ref = "paid", provider, reference
    order.paid_at = order.paid_at or now
    await _apply(session, order, now)
    order.applied_at = now
    await event_notices.order_paid(session, order)


async def cancel_unpaid(session: AsyncSession, order_id: int) -> bool:
    """Cancel an order nobody paid, and give back the code use it held. False if it was not waiting."""
    row = (
        await session.execute(
            update(Order)
            .where(Order.id == order_id, Order.status == "new", Order.applied_at.is_(None))
            .values(status="cancelled")
            .returning(Order.promo_code_id)
        )
    ).first()
    if row is None:
        return False
    await _release(session, [row.promo_code_id])
    await session.commit()
    return True


async def cancel_stale(session: AsyncSession, older_than: timedelta = STALE_AFTER) -> int:
    """Orders left unpaid for a day are cancelled, so the code uses they held come back."""
    cutoff = datetime.now(UTC) - older_than
    rows = (
        await session.execute(
            update(Order)
            .where(Order.status == "new", Order.applied_at.is_(None), Order.created_at < cutoff)
            .values(status="cancelled")
            .returning(Order.promo_code_id)
        )
    ).all()
    await _release(session, [r.promo_code_id for r in rows])
    await session.commit()
    return len(rows)


async def _apply(session: AsyncSession, order: Order, now: datetime) -> None:
    """Giving the buyer what they paid for; time bought adds onto time already there. The effect was
    copied onto the order when it was made, so a later edit of the product changes nothing here."""
    effect = order.effect
    if order.listing_id:
        listing = await session.get(Listing, order.listing_id)
        if listing is None:
            log.warning("order %s paid for a listing that is gone; nothing switched on", order.id)
            return
        if effect == "bump":
            listing.bumped_at = now
        elif effect == "highlight":
            listing.highlighted_until = _extend(listing.highlighted_until, order.days, now)
        elif effect == "top":
            listing.promoted_until = _extend(listing.promoted_until, order.days, now)
        else:
            log.warning("order %s (%s) has nothing to switch on for an ad", order.id, order.product)
    elif order.company_id:
        company = await session.get(Company, order.company_id)
        if company is None:
            log.warning("order %s paid for a company that is gone; nothing switched on", order.id)
            return
        if effect == "company_top":
            company.promoted_until = _extend(company.promoted_until, order.days, now)
        else:
            log.warning("order %s (%s) has nothing to switch on for a firm", order.id, order.product)
    else:
        log.warning("order %s has no ad or firm; nothing switched on", order.id)


def _extend(current: datetime | None, days: int, now: datetime) -> datetime:
    base = current if current and current > now else now
    return base + timedelta(days=days)


async def my_orders(session: AsyncSession, user: User) -> list[Order]:
    rows = await session.scalars(
        select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(50)
    )
    return list(rows.all())


# ---------------------------------------------------------------------------- the card


def configured() -> bool:
    return bool(settings.stripe_secret_key)


def _post(url: str, fields: list[tuple[str, str]]) -> dict:
    request = urllib.request.Request(
        url,
        data=urllib.parse.urlencode(fields).encode(),
        method="POST",
        headers={
            "Authorization": f"Bearer {settings.stripe_secret_key}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:  # noqa: S310 (fixed https URL)
        return json.loads(response.read().decode())


def checkout_fields(
    order: Order, name: str, success_url: str, cancel_url: str, now: datetime | None = None
) -> list[tuple[str, str]]:
    expires = (now or datetime.now(UTC)) + CHECKOUT_LIFETIME
    return [
        ("mode", "payment"),
        ("expires_at", str(int(expires.timestamp()))),
        ("success_url", success_url),
        ("cancel_url", cancel_url),
        ("client_reference_id", str(order.id)),
        ("line_items[0][quantity]", "1"),
        ("line_items[0][price_data][currency]", order.currency.lower()),
        ("line_items[0][price_data][unit_amount]", str(order.amount)),
        ("line_items[0][price_data][product_data][name]", name),
        ("metadata[order_id]", str(order.id)),
    ]


async def checkout_url(order: Order, name: str, success_url: str, cancel_url: str) -> str:
    """Stripe's own page takes the card details; they never touch our server."""
    if datetime.now(UTC) - order.created_at > CHECKOUT_MAX_AGE:
        # the page could outlive the order and its promo code use: the buyer orders again
        raise HTTPException(status.HTTP_409_CONFLICT, "order_too_old")
    if not configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "payments_not_configured")
    try:
        data = _post(STRIPE_API, checkout_fields(order, name, success_url, cancel_url))
    except urllib.error.HTTPError as error:
        log.error("stripe refused a checkout for order %s: %s", order.id, error.code)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "payment_failed") from error
    except OSError as error:
        log.error("stripe unreachable: %r", error)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "payment_failed") from error
    url = data.get("url")
    if not url:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "payment_failed")
    return url


def check_signature(payload: bytes, header: str | None) -> None:
    """Stripe signs every callback; without the signature anybody could grant themselves a paid ad."""
    if not settings.stripe_webhook_secret:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "webhook_not_configured")
    parts = dict(
        piece.split("=", 1) for piece in (header or "").split(",") if "=" in piece
    )
    timestamp, given = parts.get("t"), parts.get("v1")
    if not timestamp or not given:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "bad_signature")
    if abs(time.time() - int(timestamp)) > WEBHOOK_TOLERANCE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "stale_signature")
    expected = hmac.new(
        settings.stripe_webhook_secret.encode(),
        f"{timestamp}.".encode() + payload,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, given):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "bad_signature")


async def handle_event(session: AsyncSession, event: dict) -> str:
    """Only one kind of event matters: the checkout was completed and the money is there."""
    kind = event.get("type")
    if kind != "checkout.session.completed":
        return "ignored"
    data = (event.get("data") or {}).get("object") or {}
    order_id = (data.get("metadata") or {}).get("order_id") or data.get("client_reference_id")
    if not order_id:
        return "ignored"
    order = await session.get(Order, int(order_id))
    if order is None:
        log.warning("stripe paid an order we do not have: %s", order_id)
        return "unknown"
    await mark_paid(session, order, "card", data.get("payment_intent") or data.get("id"))
    return "applied"
