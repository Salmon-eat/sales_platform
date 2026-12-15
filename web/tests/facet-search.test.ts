import assert from "node:assert/strict";
import { test } from "node:test";

import { foldText, matchesQuery } from "@/lib/facet-search";

test("case and accents do not matter, Ukrainian letters stay themselves", () => {
  assert.equal(foldText("  Electricísta  Óscar "), "electricista oscar");
  assert.equal(foldText("Їжа Й ПОКРІВЛЯ"), "їжа й покрівля");
  assert.ok(matchesQuery("Fontanería", "fontaneria"));
  assert.ok(!matchesQuery("Водій автобуса", "водии"));
});

test("every typed word is found, in any order", () => {
  assert.ok(matchesQuery("Водій-далекобійник CE", "ce далек"));
  assert.ok(matchesQuery("Conductor de camión frigorífico", "frigo camion"));
  assert.ok(!matchesQuery("Conductor de autobús", "frigo"));
  assert.ok(matchesQuery("Anything", "   "));
});
