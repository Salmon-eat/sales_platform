import assert from "node:assert/strict";
import { test } from "node:test";

import { BASIS_KEY, keptPeriod, monthlyAmount, PAY_PERIODS, payPeriodsFor, PER_KEY, UNIT_KEY } from "@/lib/salary";

test("monthlyAmount counts like the API and gives no figure for a per-trip pay", () => {
  assert.equal(monthlyAmount(16, "hour"), 2560);
  assert.equal(monthlyAmount(90, "day"), 1953);
  assert.equal(monthlyAmount(400, "week"), 1732);
  assert.equal(monthlyAmount(2000, "month"), 2000);
  assert.equal(monthlyAmount(120, "trip"), null);
  assert.equal(monthlyAmount(null, "month"), null);
  assert.equal(monthlyAmount(1500, null), null);
});

test("every pay period and basis has its words", () => {
  for (const period of PAY_PERIODS) {
    assert.ok(PER_KEY[period]);
    assert.ok(UNIT_KEY[period]);
  }
  assert.deepEqual(Object.keys(BASIS_KEY).sort(), ["gross", "net"]);
});

test("per trip is offered only to trades paid by trips", () => {
  assert.ok(payPeriodsFor(true).includes("trip"));
  assert.deepEqual(payPeriodsFor(false), ["month", "week", "day", "hour"]);
});

test("a period the trade does not offer is never swapped for another", () => {
  assert.equal(keptPeriod("trip", payPeriodsFor(true)), "trip");
  assert.equal(keptPeriod("trip", payPeriodsFor(false)), null);
  assert.equal(keptPeriod("hour", payPeriodsFor(false)), "hour");
});
