import assert from "node:assert/strict";
import { test } from "node:test";

import { swipeCloses } from "@/lib/swipe-down";

test("a sheet closes when pulled far or flicked; a short slow pull springs back", () => {
  assert.equal(swipeCloses(140, 600), true);
  assert.equal(swipeCloses(60, 80), true);
  assert.equal(swipeCloses(60, 600), false);
  assert.equal(swipeCloses(20, 10), false);
});
