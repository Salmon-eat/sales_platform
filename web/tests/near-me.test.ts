import assert from "node:assert/strict";
import { test } from "node:test";

import { allowedRadius, typedRadius } from "@/lib/near-me";

test("a distance typed in km becomes metres, held within what the search takes", () => {
  assert.equal(typedRadius("7.5"), 7500);
  assert.equal(typedRadius(" 7,5 "), 7500);
  assert.equal(typedRadius("7,55"), 7600);
  assert.equal(typedRadius("0.01"), 100);
  assert.equal(typedRadius("500"), 50_000);
  assert.equal(typedRadius(""), null);
  assert.equal(typedRadius("abc"), null);
  assert.equal(typedRadius("-3"), null);
  assert.equal(allowedRadius(7500), true);
  assert.equal(allowedRadius(60_000), false);
  assert.equal(allowedRadius("600"), false);
});
