"""Tariffs: prices come from the tables the admin edits, promo codes, the free start period and
plans given by hand. Seeds from migration 0072 are in the test database."""

from datetime import date, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import event, select, update

from app.models import Order, Plan, Product, PromoCode, StartOffer, Subscription, UserRole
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


async def test_a_promo_code_lowers_the_order_and_counts_once_when_paid(db, make, login):
    owner, ad = await _ad(make, login)
    code = PromoCode(code="START10", percent=10, max_uses=5)
    db.add(code)
    await db.commit()

    order = await payments.create(db, owner, "highlight_7", ad.id, " start10 ")
    assert (order.amount, order.promo_code_id, order.status) == (449, code.id, "new")
    await db.refresh(code)
    assert code.uses == 0  # an unpaid order does not use the code up

    await payments.mark_paid(db, order, "manual")
    await payments.mark_paid(db, order, "manual")  # a second callback changes nothing
    await db.refresh(code)
    assert code.uses == 1


async def test_a_code_that_takes_everything_makes_the_order_paid_at_once(db, make, login):
    owner, ad = await _ad(make, login)
    db.add(PromoCode(code="FREE", percent=100))
    await db.commit()
    order = await payments.create(db, owner, "highlight_15", ad.id, "FREE")
    assert (order.amount, order.status, order.provider) == (0, "paid", "promo")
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


async def test_a_plan_given_by_hand_keeps_its_price_and_can_be_cancelled(db, api, login, make):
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
