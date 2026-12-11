import assert from "node:assert/strict";
import { test } from "node:test";

import { describeRange, joinRange, splitRange } from "@/lib/range-value";

test("a range reads both ends, one end, or none", () => {
  assert.deepEqual(splitRange("500-1500"), ["500", "1500"]);
  assert.deepEqual(splitRange("500-"), ["500", ""]);
  assert.deepEqual(splitRange("-1500"), ["", "1500"]);
  assert.deepEqual(splitRange(null), ["", ""]);
});

test("a range is written with digits only, and is empty when nothing is typed", () => {
  assert.equal(joinRange("1.500 €", ""), "1500-");
  assert.equal(joinRange("", "200 000"), "-200000");
  assert.equal(joinRange("500", "1500"), "500-1500");
  assert.equal(joinRange(" ", ""), "");
});

test("a closed range field says both ends, one end, or nothing", () => {
  const words = {
    format: (n: number) => `${n.toLocaleString("fr-FR")} €`,
    fromValue: (v: string) => `à partir de ${v}`,
    toValue: (v: string) => `jusqu'à ${v}`,
  };
  assert.equal(describeRange("500-15000", words), "500 € – 15\u202f000 €");
  assert.equal(describeRange("500-", words), "à partir de 500 €");
  assert.equal(describeRange("-15000", words), "jusqu'à 15\u202f000 €");
  assert.equal(describeRange("", words), null);
});
