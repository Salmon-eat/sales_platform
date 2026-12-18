"""Tariffs: prices come from the tables the admin edits, promo codes, the free start period and
plans given by hand. Seeds from migration 0072 are in the test database."""

from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import event, select, update
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm.attributes import set_committed_value

from app.api.routes.admin_tariffs import _flush_unique
from app.models import Order, Plan, PriceChange, Product, PromoCode, StartOffer, Subscription, UserRole
from app.services import payments, pricing, subscriptions

TODAY = pricing.today()


def count_queries(db) -> list[object]:
    seen: list[object] = []
    event.listen(db.sync_session, "do_orm_execute", seen.append)
    return seen


# ---------------------------------------------------------------------------- the price list


async def test_prices_come_from_the_table_and_a_change_shows_at_once(db, api):
    body = (await api.get("/v1/services", params={"lang": "uk"})).json()
    by_key = {p["key"]: p for p in body["products"]}
    assert by_key["highlight_7"] == {
        "key": "highlight_7",
        "name": "Виділення на 7 днів",
        "amount": 499,
        "currency": "EUR",
        "days": 7,
        "target": "listing",
    }
    assert by_key["company_top_30"]["target"] == "company"
    assert "bump" not in by_key  # switched off in the seeds
    assert "drivers_hire" not in by_key  # a service, not something bought on the site

    await db.execute(update(Product).where(Product.key == "highlight_7").values(price=555))
    await db.commit()
    body = (await api.get("/v1/services", params={"lang": "es"})).json()
    first = next(p for p in body["products"] if p["key"] == "highlight_7")
    assert (first["amount"], first["name"]) == (555, "Destacar 7 días")


async def test_an_unknown_or_switched_off_promotion_cannot_be_bought(db):
    with pytest.raises(KeyError):
        await pricing.get(db, "gold_stars")
    with pytest.raises(KeyError):
        await pricing.get(db, "bump")
    with pytest.raises(KeyError):
        await pricing.get(db, "drivers_hire")
    assert (await pricing.by_key(db, "bump")).effect == "bump"  # old orders still resolve


async def test_the_tariffs_page_has_both_lines_and_only_active_plans(db, api):
    body = (await api.get("/v1/tariffs", params={"lang": "uk"})).json()
    assert set(body) == {"currency", "start_offer", "plans", "promotions", "services"}
    keys = [p["key"] for p in body["plans"]]
    assert keys == [
        "basic",
        "professional",
        "business",
        "pro_start",
        "pro_business",
        "pro_premium",
        "pro_corporate",
    ]
    assert "enterprise" not in keys
    pro = next(p for p in body["plans"] if p["key"] == "professional")
    assert pro == {
        "key": "professional",
        "line": "citobazar",
        "name": "Професійний",
        "price": 2999,
        "period": "month",
        "max_ads": 10,
        "features": ["До 10 активних оголошень", "Керування оголошеннями"],
        "highlighted": True,
        "action": "choose",
    }
    corporate = next(p for p in body["plans"] if p["key"] == "pro_corporate")
    assert (corporate["price"], corporate["action"]) == (None, "quote")
    assert [p["key"] for p in body["promotions"]][:3] == ["highlight_7", "highlight_15", "highlight_30"]
    drivers = next(s for s in body["services"] if s["key"] == "drivers_hire")
    assert drivers == {
        "key": "drivers_hire",
        "name": "Підбір водіїв",
        "price": 50000,
        "price_to": 120000,
        "unit": "hire",
    }

    await db.execute(update(Plan).where(Plan.key == "business").values(active=False))
    await db.commit()
    body = (await api.get("/v1/tariffs", params={"lang": "uk"})).json()
    assert "business" not in [p["key"] for p in body["plans"]]


async def test_a_missing_translation_falls_back_to_spanish(db, api):
    await db.execute(
        update(Plan).where(Plan.key == "basic").values(name={"es": "Básico"}, features=[{"es": "Publicar"}])
    )
    await db.commit()
    body = (await api.get("/v1/tariffs", params={"lang": "de"})).json()
    basic = next(p for p in body["plans"] if p["key"] == "basic")
    assert (basic["name"], basic["features"]) == ("Básico", ["Publicar"])


# ---------------------------------------------------------------------------- the free start period


async def test_the_running_start_offer_is_the_latest_that_covers_today(db):
    await db.execute(update(StartOffer).values(active=False))
    assert await pricing.current_start_offer(db, TODAY) is None

    old = StartOffer(name="old", starts_on=TODAY - timedelta(days=60), ends_on=None)
    new = StartOffer(name="new", starts_on=TODAY - timedelta(days=5), ends_on=TODAY + timedelta(days=5))
    over = StartOffer(name="over", starts_on=TODAY - timedelta(days=9), ends_on=TODAY - timedelta(days=1))
    later = StartOffer(name="later", starts_on=TODAY + timedelta(days=1))
    off = StartOffer(name="off", starts_on=TODAY, active=False)
    db.add_all([old, new, over, later, off])
    await db.commit()
    assert (await pricing.current_start_offer(db, TODAY)).name == "new"
    assert (await pricing.current_start_offer(db, TODAY + timedelta(days=6))).name == "later"


async def test_the_page_shows_the_offer_dates(db, api):
    await db.execute(update(StartOffer).values(active=False))
    db.add(
        StartOffer(name="Start", starts_on=TODAY, ends_on=TODAY + timedelta(days=90), paid_promotion=False)
    )
    await db.commit()
    offer = (await api.get("/v1/tariffs")).json()["start_offer"]
    assert offer == {
        "starts_on": TODAY.isoformat(),
        "ends_on": (TODAY + timedelta(days=90)).isoformat(),
        "base_free": True,
        "paid_promotion": False,
    }


# ---------------------------------------------------------------------------- promo codes


async def _ad(make, login):
    owner = await login.user()
    return owner, await make.listing(owner)


async def test_a_promo_code_lowers_the_order_and_holds_a_use_from_the_start(db, make, login):
    owner, ad = await _ad(make, login)
    code = PromoCode(code="START10", percent=10, max_uses=5)
    db.add(code)
    await db.commit()

    order = await payments.create(db, owner, "highlight_7", ad.id, " start10 ")
    assert (order.amount, order.promo_code_id, order.status, order.effect) == (
        449,
        code.id,
        "new",
        "highlight",
    )
    await db.refresh(code)
    assert code.uses == 1  # held by the unpaid order, so a limited code is never over-given

    await payments.mark_paid(db, order, "manual")
    await payments.mark_paid(db, order, "manual")  # a second callback changes nothing
    await db.refresh(code)
    assert code.uses == 1


async def test_the_last_use_goes_to_the_first_order_only(db, make, login):
    owner, ad = await _ad(make, login)
    db.add(PromoCode(code="ONCE", amount=100, max_uses=1))
    await db.commit()
    await payments.create(db, owner, "highlight_7", ad.id, "ONCE")
    with pytest.raises(HTTPException) as refused:
        await payments.create(db, owner, "highlight_7", ad.id, "ONCE")
    assert refused.value.detail == "promo_code_used_up"


async def test_cancelling_an_unpaid_order_gives_the_use_back(db, make, login, api):
    owner, ad = await _ad(make, login)
    code = PromoCode(code="BACK", amount=100, max_uses=1)
    db.add(code)
    await db.commit()
    order = await payments.create(db, owner, "highlight_7", ad.id, "BACK")
    admin = await login.headers(await login.user(UserRole.ADMIN))
    assert (await api.post(f"/v1/admin/orders/{order.id}/cancel", headers=admin)).status_code == 204
    again = await api.post(f"/v1/admin/orders/{order.id}/cancel", headers=admin)
    assert (again.status_code, again.json()["detail"]) == (409, "not_waiting")
    await db.refresh(code)
    assert code.uses == 0
    # the use is free again, and a cancelled order can't go to the card page
    await payments.create(db, owner, "highlight_7", ad.id, "BACK")
    checkout = await api.post(f"/v1/my/orders/{order.id}/checkout", headers=await login.headers(owner))
    assert (checkout.status_code, checkout.json()["detail"]) == (409, "order_not_waiting")


async def test_orders_unpaid_for_a_day_are_given_up_and_free_their_uses(db, make, login):
    owner, ad = await _ad(make, login)
    code = PromoCode(code="STALE", amount=100, max_uses=3)
    db.add(code)
    await db.commit()
    old = [await payments.create(db, owner, "highlight_7", ad.id, "STALE") for _ in range(2)]
    fresh = await payments.create(db, owner, "highlight_7", ad.id, "STALE")
    paid = await payments.create(db, owner, "top_7", ad.id)
    await payments.mark_paid(db, paid, "manual")
    a_day_ago = datetime.now(UTC) - timedelta(hours=25)
    await db.execute(
        update(Order).where(Order.id.in_([o.id for o in [*old, paid]])).values(created_at=a_day_ago)
    )
    await db.commit()

    assert await payments.cancel_stale(db) == 2
    await db.refresh(code)
    assert code.uses == 1  # only the fresh order still holds one
    states = dict((await db.execute(select(Order.id, Order.status).where(Order.user_id == owner.id))).all())
    assert [states[o.id] for o in old] == ["cancelled", "cancelled"]
    assert (states[fresh.id], states[paid.id]) == ("new", "paid")

    # a card payment that lands after all still switches the order on, and takes its use again
    late = await payments.mark_paid(db, old[0], "card", "pi_late")
    await db.refresh(code)
    assert (late.status, code.uses) == ("paid", 2)


async def test_a_second_handler_with_an_old_copy_of_the_order_does_not_apply_it_again(db, make, login):
    owner, ad = await _ad(make, login)
    order = await payments.create(db, owner, "top_7", ad.id)
    await payments.mark_paid(db, order, "card", "pi_1")
    await db.refresh(ad)
    first_until = ad.promoted_until
    # what a concurrent callback would hold: a copy read before the first one finished
    set_committed_value(order, "applied_at", None)
    await payments.mark_paid(db, order, "card", "pi_1")
    await db.refresh(ad)
    assert ad.promoted_until == first_until


async def test_an_order_keeps_the_effect_it_was_bought_with(db, make, login):
    owner, ad = await _ad(make, login)
    order = await payments.create(db, owner, "highlight_7", ad.id)
    await db.execute(update(Product).where(Product.key == "highlight_7").values(effect="top"))
    await db.commit()
    await payments.mark_paid(db, order, "manual")
    await db.refresh(ad)
    assert ad.highlighted_until is not None and ad.promoted_until is None


async def test_a_code_that_takes_everything_makes_the_order_paid_at_once(db, make, login):
    owner, ad = await _ad(make, login)
    db.add(PromoCode(code="FREE", percent=100))
    await db.commit()
    order = await payments.create(db, owner, "highlight_15", ad.id, "FREE")
    assert (order.amount, order.status, order.provider) == (0, "paid", "promo")
    code = await db.scalar(select(PromoCode).where(PromoCode.code == "FREE"))
    assert code.uses == 1
    await db.refresh(ad)
    assert ad.highlighted_until is not None


@pytest.mark.parametrize(
    ("code", "error"),
    [
        (PromoCode(code="NOPE", percent=10, active=False), "unknown_promo_code"),
        (PromoCode(code="LATE", percent=10, ends_on=date(2020, 1, 1)), "promo_code_expired"),
        (PromoCode(code="SOON", percent=10, starts_on=date(2099, 1, 1)), "promo_code_expired"),
        (PromoCode(code="USED", percent=10, max_uses=1, uses=1), "promo_code_used_up"),
        (PromoCode(code="TOPONLY", percent=10, products=["top_7"]), "promo_code_not_for_product"),
    ],
    ids=lambda v: v if isinstance(v, str) else v.code,
)
async def test_a_code_that_does_not_apply_says_why(db, make, login, code, error):
    owner, ad = await _ad(make, login)
    db.add(code)
    await db.commit()
    with pytest.raises(HTTPException) as refused:
        await payments.create(db, owner, "highlight_7", ad.id, code.code)
    assert refused.value.detail == error
    assert await db.scalar(select(Order).where(Order.user_id == owner.id)) is None


async def test_a_made_up_code_is_unknown_and_an_empty_one_is_ignored(db, make, login, api):
    owner, ad = await _ad(make, login)
    headers = await login.headers(owner)
    refused = await api.post(
        "/v1/my/orders", json={"product": "top_7", "target_id": ad.id, "promo_code": "GHOST"}, headers=headers
    )
    assert (refused.status_code, refused.json()["detail"]) == (422, "unknown_promo_code")
    made = await api.post(
        "/v1/my/orders", json={"product": "top_7", "target_id": ad.id, "promo_code": ""}, headers=headers
    )
    assert (made.status_code, made.json()["amount"]) == (201, 999)


async def test_the_effect_decides_what_a_paid_order_switches_on(db, make, login):
    owner, ad = await _ad(make, login)
    order = await payments.create(db, owner, "top_7", ad.id)
    await payments.mark_paid(db, order, "manual")
    await db.refresh(ad)
    assert ad.promoted_until is not None and ad.highlighted_until is None


# ---------------------------------------------------------------------------- the admin


async def test_staff_may_look_and_only_an_admin_changes_prices(db, api, login):
    manager = await login.headers(await login.user(UserRole.MANAGER))
    admin = await login.headers(await login.user(UserRole.ADMIN))
    plans = (await api.get("/v1/admin/plans", headers=manager)).json()
    basic = next(p for p in plans if p["key"] == "basic")
    assert basic["name"]["uk"] == "Базовий"

    refused = await api.patch(f"/v1/admin/plans/{basic['id']}", json={"price": 100}, headers=manager)
    assert refused.status_code == 403
    changed = await api.patch(
        f"/v1/admin/plans/{basic['id']}", json={"price": 100, "name": None}, headers=admin
    )
    assert changed.status_code == 200
    assert (changed.json()["price"], changed.json()["name"]["uk"]) == (100, "Базовий")


async def test_the_admin_creates_plans_products_offers_codes_and_edits_commissions(db, api, login):
    admin = await login.headers(await login.user(UserRole.ADMIN))
    plan = await api.post(
        "/v1/admin/plans",
        json={
            "key": "student",
            "line": "citobazar",
            "name": {"es": "Estudiante", "uk": " Студентський "},
            "price": 499,
            "period": "month",
            "features": [{"es": "Un anuncio"}, {"uk": "   "}],
        },
        headers=admin,
    )
    assert plan.status_code == 201
    assert plan.json()["name"] == {"es": "Estudiante", "uk": "Студентський"}
    assert plan.json()["features"] == [{"es": "Un anuncio"}]
    again = await api.post(
        "/v1/admin/plans", json={"key": "student", "line": "pro", "name": {"es": "x"}}, headers=admin
    )
    assert (again.status_code, again.json()["detail"]) == (409, "plan_exists")
    no_spanish = await api.post(
        "/v1/admin/plans", json={"key": "x1", "line": "pro", "name": {"uk": "x"}}, headers=admin
    )
    assert no_spanish.status_code == 422

    bad_promotion = await api.post(
        "/v1/admin/products",
        json={"key": "urgent_7", "kind": "promotion", "name": {"es": "Urgente"}, "price": 299},
        headers=admin,
    )
    assert bad_promotion.status_code == 422  # a promotion needs an effect
    product = await api.post(
        "/v1/admin/products",
        json={
            "key": "urgent_7",
            "kind": "promotion",
            "name": {"es": "Urgente"},
            "price": 299,
            "days": 7,
            "effect": "highlight",
        },
        headers=admin,
    )
    assert (product.status_code, product.json()["target"]) == (201, "listing")
    long_key = await api.post(
        "/v1/admin/products",
        json={"key": "k" * 31, "kind": "service", "name": {"es": "Largo"}},
        headers=admin,
    )
    assert long_key.status_code == 422  # keys fit orders.product (30)
    no_days = await api.post(
        "/v1/admin/products",
        json={"key": "top_0", "kind": "promotion", "name": {"es": "Top"}, "price": 100, "effect": "top"},
        headers=admin,
    )
    assert (no_days.status_code, no_days.json()["detail"]) == (422, "promotion_needs_days")
    bump = await api.post(
        "/v1/admin/products",
        json={"key": "bump_2", "kind": "promotion", "name": {"es": "Subir"}, "price": 100, "effect": "bump"},
        headers=admin,
    )
    assert bump.status_code == 201  # a bump is instant
    shortened = await api.patch(f"/v1/admin/products/{product.json()['id']}", json={"days": 0}, headers=admin)
    assert (shortened.status_code, shortened.json()["detail"]) == (422, "promotion_needs_days")
    service_effect = await api.post(
        "/v1/admin/products",
        json={"key": "svc_top", "kind": "service", "name": {"es": "S"}, "effect": "top", "days": 0},
        headers=admin,
    )
    assert (service_effect.status_code, service_effect.json()["detail"]) == (422, "service_has_no_effect")
    bad_range = await api.post(
        "/v1/admin/products",
        json={"key": "svc_x", "kind": "service", "name": {"es": "S"}, "price": 500, "price_to": 100},
        headers=admin,
    )
    assert (bad_range.status_code, bad_range.json()["detail"]) == (422, "price_range")

    offer = await api.post(
        "/v1/admin/start-offers",
        json={"name": "Verano", "starts_on": "2027-06-01", "ends_on": "2027-05-01"},
        headers=admin,
    )
    assert offer.status_code == 422

    code = await api.post(
        "/v1/admin/promo-codes",
        json={"code": "summer-5", "amount": 500, "products": ["urgent_7"]},
        headers=admin,
    )
    assert (code.status_code, code.json()["code"]) == (201, "SUMMER-5")
    both = await api.post(
        "/v1/admin/promo-codes", json={"code": "X-1", "amount": 5, "percent": 5}, headers=admin
    )
    assert both.status_code == 422
    unknown = await api.post(
        "/v1/admin/promo-codes",
        json={"code": "X-2", "percent": 5, "products": ["drivers_hire"]},
        headers=admin,
    )
    assert (unknown.status_code, unknown.json()["detail"]) == (422, "unknown_product")

    commission = await api.patch("/v1/admin/commissions/parts_sale", json={"percent_max": 700}, headers=admin)
    assert (commission.json()["percent_max"], commission.json()["enabled"]) == (700, False)
    wrong = await api.patch("/v1/admin/commissions/parts_sale", json={"percent_max": 100}, headers=admin)
    assert wrong.status_code == 422


# ---------------------------------------------------------------------------- plans given by hand


async def test_a_plan_given_by_hand_keeps_its_price_and_can_be_cancelled(db, api, login, make, monkeypatch):
    # inside the month given below, whatever day the tests run
    monkeypatch.setattr(subscriptions, "today", lambda: date(2027, 2, 1))
    admin_user = await login.user(UserRole.ADMIN)
    admin = await login.headers(admin_user)
    person = await login.user(email="Client@Example.test")
    made = await api.post(
        "/v1/admin/subscriptions",
        json={
            "email": "client@example.test",
            "plan_key": "professional",
            "months": 1,
            "starts_on": "2027-01-31",
        },
        headers=admin,
    )
    assert made.status_code == 201
    row = made.json()
    assert (row["who"], row["plan_key"], row["price"], row["ends_on"], row["status"]) == (
        person.email,
        "professional",
        2999,
        "2027-02-28",
        "active",
    )

    await db.execute(update(Plan).where(Plan.key == "professional").values(price=3999))
    await db.commit()
    listed = (await api.get("/v1/admin/subscriptions", headers=admin)).json()
    assert listed[0]["price"] == 2999  # a later price change does not touch it

    cancelled = await api.post(f"/v1/admin/subscriptions/{row['id']}/cancel", headers=admin)
    assert cancelled.json()["status"] == "cancelled"
    twice = await api.post(f"/v1/admin/subscriptions/{row['id']}/cancel", headers=admin)
    assert twice.status_code == 409

    firm = await make.company(person)
    both = await api.post(
        "/v1/admin/subscriptions",
        json={"email": person.email, "company_id": firm.id, "plan_key": "pro_start", "months": 1},
        headers=admin,
    )
    assert both.status_code == 422


async def test_an_active_plan_past_its_end_reads_as_expired(db, login, api):
    admin_user = await login.user(UserRole.ADMIN)
    person = await login.user()
    row = await subscriptions.assign(
        db,
        admin_user,
        plan_key="pro_start",
        months=1,
        email=person.email,
        starts_on=TODAY - timedelta(days=90),
    )
    assert row.status == "active" and row.state(TODAY) == "expired"
    headers = await login.headers(admin_user)
    expired = (await api.get("/v1/admin/subscriptions", params={"status": "expired"}, headers=headers)).json()
    assert [r["id"] for r in expired] == [row.id]
    active = (await api.get("/v1/admin/subscriptions", params={"status": "active"}, headers=headers)).json()
    assert row.id not in [r["id"] for r in active]


async def test_each_subscription_gets_its_own_names_and_the_list_costs_the_same(db, login, make):
    staff = await login.user(UserRole.ADMIN)
    people = [await login.user() for _ in range(3)]
    firm = await make.company(people[0])
    rows = [await subscriptions.assign(db, staff, plan_key="basic", months=1, email=p.email) for p in people]
    rows.append(await subscriptions.assign(db, staff, plan_key="pro_premium", months=2, company_id=firm.id))

    out = await subscriptions.as_dicts(db, rows)
    assert [r["who"] for r in out] == [p.email for p in people] + [firm.name]
    assert [r["plan_key"] for r in out] == ["basic", "basic", "basic", "pro_premium"]

    db.expunge_all()
    one = await db.scalars(select(Subscription).where(Subscription.id == rows[0].id))
    queries = count_queries(db)
    await subscriptions.as_dicts(db, list(one))
    short = len(queries)
    db.expunge_all()
    many = list(await db.scalars(select(Subscription).where(Subscription.id.in_([r.id for r in rows]))))
    queries.clear()
    await subscriptions.as_dicts(db, many)
    assert (short, len(queries)) == (2, 3)  # plans and people, plus firms when there are any
    assert await subscriptions.as_dicts(db, []) == []


# ---------------------------------------------------------------------------- price history


async def test_every_price_change_is_kept_and_cannot_be_rewritten(db, api, login):
    admin_user = await login.user(UserRole.ADMIN)
    admin = await login.headers(admin_user)
    product = await db.scalar(select(Product).where(Product.key == "highlight_30"))
    await api.patch(
        f"/v1/admin/products/{product.id}", json={"price": 2499, "name": {"es": "X"}}, headers=admin
    )
    await api.patch(f"/v1/admin/products/{product.id}", json={"sort": 3}, headers=admin)  # not a price
    made = await api.post(
        "/v1/admin/plans",
        json={"key": "trial", "line": "citobazar", "name": {"es": "Prueba"}, "price": 0, "period": "once"},
        headers=admin,
    )

    manager = await login.headers(await login.user(UserRole.MANAGER))
    changes = (
        await api.get(
            "/v1/admin/price-changes", params={"entity": "product", "entity_id": product.id}, headers=manager
        )
    ).json()
    assert [(c["field"], c["old_value"], c["new_value"], c["changed_by"]) for c in changes] == [
        ("price", "1999", "2499", admin_user.id)
    ]
    plan_changes = (
        await api.get(
            "/v1/admin/price-changes",
            params={"entity": "plan", "entity_id": made.json()["id"]},
            headers=admin,
        )
    ).json()
    assert sorted((c["field"], c["old_value"], c["new_value"]) for c in plan_changes) == [
        ("period", None, "once"),
        ("price", None, "0"),
    ]

    with pytest.raises(DBAPIError):
        async with db.begin_nested():
            await db.execute(update(PriceChange).values(new_value="1"))


async def test_only_a_taken_key_is_reported_as_existing(db):
    # breaks a check, not a unique key: the error is not turned into "*_exists"
    db.add(Product(key="broken", kind="promotion", name={"es": "x"}, price=None))
    with pytest.raises(IntegrityError):
        await _flush_unique(db, "product")


async def test_the_admin_orders_list_names_each_product(db, api, login, make):
    owner, ad = await _ad(make, login)
    await payments.create(db, owner, "highlight_7", ad.id)
    admin = await login.headers(await login.user(UserRole.ADMIN))
    rows = (await api.get("/v1/admin/orders", params={"lang": "uk"}, headers=admin)).json()
    mine = next(r for r in rows if r["listing_id"] == ad.id)
    assert (mine["product_name"], mine["effect"]) == ("Виділення на 7 днів", "highlight")


async def test_an_old_unpaid_order_is_not_sent_to_the_card_page(db, make, login, api):
    owner, ad = await _ad(make, login)
    order = await payments.create(db, owner, "top_7", ad.id)
    await db.execute(
        update(Order).where(Order.id == order.id).values(created_at=datetime.now(UTC) - timedelta(hours=23))
    )
    await db.commit()
    checkout = await api.post(f"/v1/my/orders/{order.id}/checkout", headers=await login.headers(owner))
    assert (checkout.status_code, checkout.json()["detail"]) == (409, "order_too_old")
