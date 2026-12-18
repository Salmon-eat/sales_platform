import assert from "node:assert/strict";
import { test } from "node:test";

import {
  basisToPercent,
  centsToEuros,
  eurosToCents,
  formatMoney,
  linesOf,
  offerMonths,
  paidAfterStart,
  percentToBasis,
  planButton,
  servicePrice,
} from "@/lib/tariffs";

// Intl puts a no-break space between a number and "€"; compare with plain spaces
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

test("money shows cents only when there are some", () => {
  assert.equal(plain(formatMoney(499, "uk")), "4,99 €");
  assert.equal(plain(formatMoney(9900, "uk")), "99 €");
  assert.equal(plain(formatMoney(120000, "uk")), "1 200 €");
  assert.equal(formatMoney(2999, "en"), "€29.99");
});

test("a service price is a range, a 'from' price, a fixed price or on request", () => {
  assert.deepEqual(servicePrice({ price: null, price_to: null }, "uk"), {
    type: "onRequest",
  });
  const range = servicePrice({ price: 50000, price_to: 120000 }, "uk");
  assert.equal(range.type, "range");
  if (range.type === "range")
    assert.equal(`${range.from}–${plain(range.to)}`, "500–1 200 €");
  const from = servicePrice({ price: 9900, price_to: null }, "uk");
  assert.deepEqual(from.type === "from" && plain(from.amount), "99 €");
  assert.equal(
    servicePrice({ price: 9900, price_to: 9900 }, "uk").type,
    "fixed",
  );
});

test("a plan's button: post an ad, coming soon, or the request forms", () => {
  assert.deepEqual(planButton({ action: "post", line: "citobazar" }, "uk"), {
    type: "link",
    href: "/ua/rozmistyty-oholoshennia",
    label: "createAd",
  });
  assert.deepEqual(planButton({ action: "choose", line: "citobazar" }, "uk"), {
    type: "soon",
  });
  assert.deepEqual(planButton({ action: "request", line: "pro" }, "es"), {
    type: "link",
    href: "/es/citobazar-pro#solicitar",
    label: "leaveRequest",
  });
  assert.deepEqual(planButton({ action: "quote", line: "citobazar" }, "en"), {
    type: "link",
    href: "/en/contact",
    label: "getOffer",
  });
});

test("the start offer counts whole months and marks the paid plans", () => {
  assert.equal(
    offerMonths({ starts_on: "2026-12-18", ends_on: "2027-03-18" }),
    3,
  );
  assert.equal(
    offerMonths({ starts_on: "2026-12-18", ends_on: "2027-03-17" }),
    2,
  );
  assert.equal(offerMonths({ starts_on: "2026-12-18", ends_on: null }), null);
  const offer = {
    starts_on: "2026-12-18",
    ends_on: null,
    base_free: true,
    paid_promotion: true,
  };
  assert.equal(paidAfterStart({ price: 2999 }, offer), true);
  assert.equal(paidAfterStart({ price: 0 }, offer), false);
  assert.equal(paidAfterStart({ price: null }, offer), false);
  assert.equal(paidAfterStart({ price: 2999 }, null), false);
});

test("euros typed in the admin become cents, and back", () => {
  assert.equal(eurosToCents("4,99"), 499);
  assert.equal(eurosToCents("4.9"), 490);
  assert.equal(eurosToCents("1 200"), 120000);
  assert.equal(eurosToCents("€ 99"), 9900);
  assert.equal(eurosToCents(""), null);
  assert.equal(eurosToCents("4,999"), undefined);
  assert.equal(eurosToCents("-5"), undefined);
  assert.equal(eurosToCents("abc"), undefined);
  assert.equal(centsToEuros(499), "4.99");
  assert.equal(centsToEuros(9900), "99");
  assert.equal(centsToEuros(null), "");
});

test("percentages are kept in basis points", () => {
  assert.equal(percentToBasis("5"), 500);
  assert.equal(percentToBasis("2,5 %"), 250);
  assert.equal(percentToBasis(""), null);
  assert.equal(percentToBasis("101"), undefined);
  assert.equal(basisToPercent(250), "2.5");
  assert.equal(basisToPercent(null), "");
});

test("features typed one per line", () => {
  assert.deepEqual(linesOf(" Бізнес-профіль \n\n Пріоритетна підтримка\r\n"), [
    "Бізнес-профіль",
    "Пріоритетна підтримка",
  ]);
});
