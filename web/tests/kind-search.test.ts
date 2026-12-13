import assert from "node:assert/strict";
import { test } from "node:test";

import { foldWords, kindWords, matchesKind, shownKinds } from "@/lib/kind-search";
import type { CategoryNode } from "@/lib/types";

const node = (name: string, search_words: string[], children: CategoryNode[] = []): CategoryNode =>
  ({ id: 1, slug: name, slugs: {}, name, icon: null, synonyms: [], search_words, children }) as unknown as CategoryNode;

const REEFER = foldWords(["Frigoríficos", "Рефрижератори", "водій рефа", "reefer", "camión frigo"]);
const TANKER = foldWords(["Cisternas", "Цистерни", "бензовоз", "Tanker"]);

test("a kind is found by any word of any language, accents and case aside", () => {
  assert.equal(matchesKind(REEFER, "реф"), true);
  assert.equal(matchesKind(REEFER, "FRIGO"), true);
  assert.equal(matchesKind(REEFER, "frigorificos"), true);
  assert.equal(matchesKind(TANKER, "реф"), false);
});

test("every typed word must start a word of the kind", () => {
  assert.equal(matchesKind(REEFER, "водій реф"), true);
  assert.equal(matchesKind(REEFER, "водій цист"), false);
});

test("one slip is forgiven from four letters, never in shorter words", () => {
  assert.equal(matchesKind(REEFER, "refeer"), true); // two neighbours swapped
  assert.equal(matchesKind(REEFER, "refer"), true); // a letter left out
  assert.equal(matchesKind(TANKER, "бензавоз"), true); // a letter changed
  assert.equal(matchesKind(TANKER, "tnk"), false); // too short to guess
});

test("a sector answers for the kinds inside it", () => {
  const sector = node("Hostelería", ["Hostelería", "Готелі й ресторани"], [node("Cocinero", ["Cocinero", "кухар", "chef"])]);
  assert.equal(matchesKind(foldWords(kindWords(sector)), "кух"), true);
  // a node without words still answers for its name
  assert.deepEqual(kindWords(node("Otros", [])), ["Otros"]);
});

test("nothing typed keeps everything; otherwise only the matching keys", () => {
  const index = { frigo: REEFER, cisterna: TANKER };
  assert.equal(shownKinds(index, "  "), null);
  assert.deepEqual([...(shownKinds(index, "бенз") ?? [])], ["cisterna"]);
  assert.equal(shownKinds(index, "xyz")?.size, 0);
});
