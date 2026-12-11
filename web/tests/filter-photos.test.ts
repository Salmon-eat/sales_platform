import assert from "node:assert/strict";
import { test } from "node:test";

import { valuePhotos } from "@/lib/filter-photos";

test("a block without photos gives none", () => {
  assert.equal(valuePhotos({}, "a.body"), undefined);
});

test("a value's photo sits under its attribute, the 'a.' left out", () => {
  const photo = valuePhotos({ photos: { dir: "motor" } }, "a.truck_type");
  assert.equal(photo?.("tipper"), "/kinds/motor/truck_type/tipper.webp");
});

