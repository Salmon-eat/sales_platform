import assert from "node:assert/strict";
import { test } from "node:test";

import { roundedDown } from "@/lib/listing-format";

test("a badge count is a round floor that never claims more than there is", () => {
  assert.equal(roundedDown(6932), 6900);
  assert.equal(roundedDown(10450), 10000);
  assert.equal(roundedDown(123456), 120000);
  assert.equal(roundedDown(100), 100);
  assert.equal(roundedDown(99), 99);
  assert.equal(roundedDown(0), 0);
});
