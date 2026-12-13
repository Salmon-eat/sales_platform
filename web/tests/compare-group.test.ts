import assert from "node:assert/strict";
import { test } from "node:test";

import { compareGroup } from "@/lib/sections";

test("ads are compared within their kind, parts within their kind of part", () => {
  const car = { section_key: "motor", category: { key: "coches" }, tags: [{ key: "fuel", value: "diesel" }] };
  assert.equal(compareGroup(car), "coches");
  const brakes = { section_key: "motor", category: { key: "recambios" }, tags: [{ key: "part_kind", value: "brakes" }] };
  assert.equal(compareGroup(brakes), "recambios:brakes");
  // a part that names no kind of part is compared with the other such parts
  assert.equal(compareGroup({ section_key: "motor", category: { key: "recambios" }, tags: [] }), "recambios");
});
