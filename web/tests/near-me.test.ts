import assert from "node:assert/strict";
import { test } from "node:test";

import { allowedRadius, NEAR_MAX_M, NEAR_MIN_M } from "@/lib/near-me";
import { rangeScale, SLIDER_STEPS } from "@/lib/range-scale";

test("a radius is taken only within what the search takes", () => {
  assert.equal(allowedRadius(7500), true);
  assert.equal(allowedRadius(60_000), false);
  assert.equal(allowedRadius("600"), false);
});

test("every radius the slider gives is one the search takes, and the first kilometres get room", () => {
  const scale = rangeScale(NEAR_MIN_M, NEAR_MAX_M);
  for (let pos = 0; pos <= SLIDER_STEPS; pos += 7) assert.ok(allowedRadius(scale.toValue(pos)), String(pos));
  assert.ok(scale.toPos(1000) > SLIDER_STEPS / 10, "1 km is not squeezed into the edge");
  assert.equal(scale.toValue(0), NEAR_MIN_M);
  assert.equal(scale.toValue(SLIDER_STEPS), NEAR_MAX_M);
});
