import assert from "node:assert/strict";
import { test } from "node:test";

import { rangeScale, roundingUnit, SLIDER_STEPS } from "@/lib/range-scale";

test("the rounding unit follows the size of the range", () => {
  assert.equal(roundingUnit(23286), 100);
  assert.equal(roundingUnit(250000), 1000);
  assert.equal(roundingUnit(24), 1);
});

test("the ends of the track are the ends of the range", () => {
  const scale = rangeScale(664, 23950);
  assert.equal(scale.toValue(0), 664);
  assert.equal(scale.toValue(SLIDER_STEPS), 23950);
  assert.equal(scale.toPos(100), 0);
  assert.equal(scale.toPos(99999), SLIDER_STEPS);
});

test("a wide range gives the cheap end more of the track", () => {
  const scale = rangeScale(600, 90000);
  assert.ok(scale.toValue(SLIDER_STEPS / 2) < 30000);
});

test("years stay straight and whole", () => {
  const scale = rangeScale(2000, 2024);
  assert.equal(scale.toValue(SLIDER_STEPS / 2), 2012);
  assert.equal(scale.toPos(2012), SLIDER_STEPS / 2);
});

test("a number and its position agree", () => {
  const scale = rangeScale(664, 23950);
  for (const value of [1000, 5000, 12000, 20000]) {
    const back = scale.toValue(scale.toPos(value));
    assert.ok(Math.abs(back - value) / value < 0.05, `${value} → ${back}`);
  }
});
