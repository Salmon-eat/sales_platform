import assert from "node:assert/strict";
import { test } from "node:test";

import {
  commissionBody,
  currentOffer,
  planBody,
  productBody,
  promoCodeBody,
  startOfferBody,
  subscriptionBody,
  textIn,
} from "@/lib/admin-tariffs";

function form(values: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) {
    for (const one of Array.isArray(value) ? value : [value])
      data.append(name, one);
  }
  return data;
}

test("a plan form becomes the API body, in cents, with features matched by line", () => {
  const parsed = planBody(
    form({
      key: "professional",
      line: "citobazar",
      name_es: "Profesional",
      name_uk: "Професійний",
      price: "29,99",
      period: "month",
      max_ads: "10",
      features_es: "Hasta 10 anuncios\nEstadísticas",
      features_uk: "До 10 оголошень",
      highlighted: "on",
      action: "choose",
      active: "on",
      sort: "",
    }),
    true,
  );
  assert.deepEqual(parsed, {
    ok: true,
    body: {
      key: "professional",
      line: "citobazar",
      name: { es: "Profesional", uk: "Професійний" },
      price: 2999,
      period: "month",
      max_ads: 10,
      features: [
        { es: "Hasta 10 anuncios", uk: "До 10 оголошень" },
        { es: "Estadísticas" },
      ],
      highlighted: true,
      action: "choose",
      active: true,
      sort: 0,
    },
  });
});

test("a feature missing in one language keeps the next ones in their places", () => {
  const parsed = planBody(
    form({
      line: "pro",
      name_es: "PRO",
      price: "",
      action: "request",
      features_es: "Uno\nDos\nTres",
      features_en: "One\n\nThree",
      features_uk: "\n\n",
    }),
    false,
  );
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.body.features, [
    { es: "Uno", en: "One" },
    { es: "Dos" },
    { es: "Tres", en: "Three" },
  ]);
});

test("an edited plan never sends its key; the wrong field is named", () => {
  const base = { line: "pro", name_es: "PRO", price: "", action: "request" };
  const edited = planBody(form({ ...base, key: "changed" }), false);
  assert.ok(edited.ok && !("key" in edited.body));
  assert.deepEqual(planBody(form({ ...base, name_es: "" }), false), {
    ok: false,
    error: "name_es",
  });
  assert.deepEqual(planBody(form({ ...base, price: "12,345" }), false), {
    ok: false,
    error: "price",
  });
  assert.deepEqual(
    planBody(form({ ...base, features_uk: "лише українською" }), false),
    {
      ok: false,
      error: "features_es",
    },
  );
  assert.deepEqual(planBody(form({ ...base, key: "Bad Key" }), true), {
    ok: false,
    error: "key",
  });
});

test("a promotion needs a price and an effect; a service may be a range", () => {
  const promo = {
    key: "highlight_7",
    kind: "promotion",
    name_es: "Destacar",
    days: "7",
    active: "on",
  };
  assert.deepEqual(productBody(form({ ...promo, price: "4,99" }), true), {
    ok: false,
    error: "effect",
  });
  const ok = productBody(
    form({ ...promo, price: "4,99", effect: "highlight" }),
    true,
  );
  assert.ok(ok.ok && ok.body.price === 499 && ok.body.days === 7);
  const service = {
    key: "drivers_hire",
    kind: "service",
    name_es: "Conductores",
    unit: "hire",
  };
  const range = productBody(
    form({ ...service, price: "500", price_to: "1200" }),
    true,
  );
  assert.ok(
    range.ok && range.body.price === 50000 && range.body.price_to === 120000,
  );
  assert.deepEqual(
    productBody(form({ ...service, price: "500", price_to: "100" }), true),
    {
      ok: false,
      error: "price_to",
    },
  );
});

test("a start offer has a name and dates in order", () => {
  const ok = startOfferBody(
    form({
      name: "Start",
      starts_on: "2026-12-18",
      ends_on: "2027-03-18",
      base_free: "on",
    }),
  );
  assert.deepEqual(ok, {
    ok: true,
    body: {
      name: "Start",
      starts_on: "2026-12-18",
      ends_on: "2027-03-18",
      base_free: true,
      paid_promotion: false,
      active: false,
    },
  });
  assert.deepEqual(
    startOfferBody(
      form({ name: "Start", starts_on: "2027-01-01", ends_on: "2026-01-01" }),
    ),
    {
      ok: false,
      error: "ends_on",
    },
  );
});

test("a promo code has exactly one discount; an edited one sends only its limits", () => {
  const fresh = promoCodeBody(
    form({
      code: "start-10",
      percent: "10",
      products: ["highlight_7", "top_7"],
    }),
    true,
  );
  assert.deepEqual(fresh.ok && fresh.body, {
    code: "START-10",
    percent: 10,
    amount: null,
    products: ["highlight_7", "top_7"],
    starts_on: null,
    ends_on: null,
    max_uses: null,
    active: false,
  });
  assert.deepEqual(
    promoCodeBody(form({ code: "BOTH", percent: "10", amount: "2" }), true),
    {
      ok: false,
      error: "discount",
    },
  );
  assert.deepEqual(promoCodeBody(form({ code: "NONE" }), true), {
    ok: false,
    error: "discount",
  });
  const edited = promoCodeBody(
    form({ code: "IGNORED", max_uses: "5", active: "on" }),
    false,
  );
  assert.ok(
    edited.ok && !("code" in edited.body) && edited.body.max_uses === 5,
  );
});

test("commissions are typed in percent and kept in basis points", () => {
  assert.deepEqual(
    commissionBody(form({ percent_min: "5", percent_max: "10" })),
    {
      ok: true,
      body: {
        percent_min: 500,
        percent_max: 1000,
        fixed_from: null,
        enabled: false,
      },
    },
  );
  assert.deepEqual(
    commissionBody(form({ percent_min: "10", percent_max: "5" })),
    {
      ok: false,
      error: "percent_max",
    },
  );
});

test("a plan given by hand goes to a person or to a firm, never both", () => {
  assert.deepEqual(
    subscriptionBody(
      form({ email: "Ana@Example.com", plan_key: "pro_start", months: "3" }),
    ),
    {
      ok: true,
      body: {
        email: "ana@example.com",
        plan_key: "pro_start",
        months: 3,
        starts_on: null,
        note: null,
      },
    },
  );
  assert.deepEqual(
    subscriptionBody(
      form({
        company_id: "7",
        plan_key: "business",
        months: "12",
        note: " deal ",
      }),
    ),
    {
      ok: true,
      body: {
        company_id: 7,
        plan_key: "business",
        months: 12,
        starts_on: null,
        note: "deal",
      },
    },
  );
  assert.deepEqual(
    subscriptionBody(
      form({ email: "a@b.es", company_id: "7", plan_key: "x1", months: "1" }),
    ),
    {
      ok: false,
      error: "who",
    },
  );
  assert.deepEqual(
    subscriptionBody(
      form({ email: "a@b.es", plan_key: "pro_start", months: "25" }),
    ),
    {
      ok: false,
      error: "months",
    },
  );
});

test("an admin sees a name in their language, else in Spanish", () => {
  assert.equal(textIn({ es: "Básico", uk: "Базовий" }, "uk"), "Базовий");
  assert.equal(textIn({ es: "Básico" }, "ru"), "Básico");
});

test("the free period running today is the latest active one that has started and not ended", () => {
  const offer = (
    id: number,
    starts_on: string,
    ends_on: string | null,
    active = true,
  ) => ({
    id,
    name: `#${id}`,
    starts_on,
    ends_on,
    base_free: true,
    paid_promotion: true,
    active,
  });
  const offers = [
    offer(1, "2026-12-01", "2027-03-01"),
    offer(2, "2026-12-10", null),
    offer(3, "2026-12-15", null, false),
    offer(4, "2027-01-01", null),
  ];
  assert.equal(currentOffer(offers, "2026-12-18")?.id, 2);
  assert.equal(
    currentOffer([offer(1, "2026-01-01", "2026-02-01")], "2026-12-18"),
    null,
  );
});
