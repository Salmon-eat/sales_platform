import assert from "node:assert/strict";
import { test } from "node:test";

import { sectionFieldsOf } from "@/lib/taxonomy";

const fields = [{ key: "km" }, { key: "warranty" }, { key: "fuel" }];

test("a kind takes every section field unless it names the ones it takes", () => {
  assert.deepEqual(sectionFieldsOf(fields, { section_fields: null }), fields);
  assert.deepEqual(sectionFieldsOf(fields, {}), fields);
  assert.deepEqual(sectionFieldsOf(fields, null), fields);
  assert.deepEqual(sectionFieldsOf(fields, { section_fields: ["warranty"] }), [{ key: "warranty" }]);
  assert.deepEqual(sectionFieldsOf(fields, { section_fields: [] }), []);
});
