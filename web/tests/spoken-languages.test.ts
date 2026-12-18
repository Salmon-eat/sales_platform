import assert from "node:assert/strict";
import { test } from "node:test";

import { inListOrder, languageName, spokenLanguages } from "@/lib/spoken-languages";
import type { AttributeDef, Taxonomy } from "@/lib/types";

const field = (key: string, options: AttributeDef["options"]) => ({ key, options }) as AttributeDef;
const taxonomy = {
  sections: [
    { key: "cars", attributes: [field("fuel", [{ value: "diesel", label: "Дизель" }])], categories: [] },
    {
      key: "jobs",
      attributes: [
        field("team_language", [
          { value: "es", label: "Іспанською", name: "Іспанська" },
          { value: "ca-valencia", label: "Валенсійською", name: "Валенсійська" },
          { value: "ur", label: "Мовою урду", name: "Урду" },
        ]),
      ],
      categories: [],
    },
  ],
} as unknown as Taxonomy;

test("the list comes from the taxonomy, named for a CV row, in its order", () => {
  assert.deepEqual(spokenLanguages(taxonomy), [
    { value: "es", name: "Іспанська" },
    { value: "ca-valencia", name: "Валенсійська" },
    { value: "ur", name: "Урду" },
  ]);
  assert.deepEqual(spokenLanguages({ sections: [] }), []);
});

test("names and order of a CV's languages", () => {
  const list = spokenLanguages(taxonomy);
  assert.equal(languageName(list, "ur"), "Урду");
  assert.equal(languageName(list, "xx"), "xx");
  assert.deepEqual(inListOrder(list, { ur: "b1", es: "native", xx: "a1" }), [
    ["es", "native"],
    ["ur", "b1"],
    ["xx", "a1"],
  ]);
});
