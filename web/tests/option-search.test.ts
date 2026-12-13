import assert from "node:assert/strict";
import { test } from "node:test";

import { exactOption, matchOptions } from "@/lib/option-search";

const provinces = ["Álava", "Albacete", "Alicante", "Ávila", "Islas Baleares", "Valencia", "Las Palmas"].map((name, id) => ({ id, name }));
const names = (q: string) => matchOptions(provinces, q).map((p) => p.name);

test("a few letters find the options, accents and case aside, those that start with them first", () => {
  assert.deepEqual(names("ali"), ["Alicante"]);
  assert.deepEqual(names("AVILA"), ["Ávila"]);
  // starting with the letters first, then holding them anywhere
  assert.deepEqual(names("al"), ["Álava", "Albacete", "Alicante", "Islas Baleares", "Valencia", "Las Palmas"]);
  assert.deepEqual(names("bal"), ["Islas Baleares"]);
  assert.deepEqual(names("  "), provinces.map((p) => p.name));
  assert.deepEqual(names("xyz"), []);
  assert.deepEqual(matchOptions([{ name: "Валенсія" }, { name: "Авіла" }], "вал"), [{ name: "Валенсія" }]);
});

test("the option typed in full is found as it is", () => {
  assert.equal(exactOption(provinces, "valencia")?.name, "Valencia");
  assert.equal(exactOption(provinces, "valen"), undefined);
});
