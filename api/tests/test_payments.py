"""Money rules that hold without a database: promo code arithmetic, the clock and the signature."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.models.order import Order
from app.models.tariff import PromoCode
from app.services import payments, pricing

NOW = datetime(2026, 9, 25, 12, tzinfo=UTC)


def test_a_promo_code_takes_whole_cents_off_and_never_goes_below_zero() -> None:
    assert pricing.discounted(999, PromoCode(percent=10)) == 899  # 99.9 off, rounded for the buyer
    assert pricing.discounted(499, PromoCode(percent=100)) == 0
    assert pricing.discounted(499, PromoCode(amount=200)) == 299
    assert pricing.discounted(499, PromoCode(amount=10_000)) == 0


def test_time_bought_adds_on_instead_of_resetting() -> None:
    # nothing yet: seven days from now
    assert payments._extend(None, 7, NOW) == NOW + timedelta(days=7)
    # still running: the new week starts when the old one ends
    running = NOW + timedelta(days=3)
    assert payments._extend(running, 7, NOW) == running + timedelta(days=7)
    # long finished: from now, not from the old date
    assert payments._extend(NOW - timedelta(days=30), 7, NOW) == NOW + timedelta(days=7)


def test_a_checkout_asks_stripe_for_the_right_amount() -> None:
    order = Order(id=5, product="top_7", amount=799, currency="EUR")
    fields = dict(payments.checkout_fields(order, "Citobazar · top_7", "https://s/ok", "https://s/no"))
    assert fields["line_items[0][price_data][unit_amount]"] == "799"
    assert fields["line_items[0][price_data][currency]"] == "eur"
    assert fields["metadata[order_id]"] == "5"
    assert fields["mode"] == "payment"


def test_a_card_page_dies_before_the_order_is_given_up() -> None:
    order = Order(id=5, product="top_7", amount=799, currency="EUR")
    fields = dict(payments.checkout_fields(order, "x", "https://s/ok", "https://s/no", now=NOW))
    assert fields["expires_at"] == str(int((NOW + timedelta(hours=1)).timestamp()))
    # the oldest order that may open a page, plus the page's life, is still before the order is given up
    assert payments.CHECKOUT_MAX_AGE + payments.CHECKOUT_LIFETIME < payments.STALE_AFTER


async def test_an_order_too_old_gets_no_card_page() -> None:
    order = Order(
        id=5, product="top_7", amount=799, currency="EUR", created_at=datetime.now(UTC) - timedelta(hours=23)
    )
    with pytest.raises(HTTPException) as refused:
        await payments.checkout_url(order, "x", "https://s/ok", "https://s/no")
    assert (refused.value.status_code, refused.value.detail) == (409, "order_too_old")


def test_an_unsigned_callback_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_test")
    with pytest.raises(HTTPException) as refused:
        payments.check_signature(b"{}", None)
    assert refused.value.detail == "bad_signature"


def test_without_a_secret_nothing_is_accepted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "stripe_webhook_secret", "")
    with pytest.raises(HTTPException) as refused:
        payments.check_signature(b"{}", "t=1,v1=abc")
    assert refused.value.status_code == 503
