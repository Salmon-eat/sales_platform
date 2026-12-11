import assert from "node:assert/strict";
import { test } from "node:test";

import { cardFacts } from "@/lib/card-facts";
import type { CardTag } from "@/lib/types";

const tag = (key: string, label: string, value?: string): CardTag => ({ key, label, kind: "info", value });
const tags = [
  tag("rooms", "3", "3"),
  tag("operation", "Venta", "sale"),
  tag("features.pool", "Piscina"),
  tag("features.lift", "Ascensor"),
  tag("floor", "Planta: 2", "2"),
  tag("energy", "C", "c"),
  tag("garage", "Garaje"),
];
const words = (key: string, value: string) => (key === "rooms" ? `${value} hab.` : null);

test("the facts come in the section's order, in their words or the tag's, and a missing one is left out", () => {
  const ui = {
    cardFacts: [
      { key: "area", icon: "ruler" },
      { key: "rooms", icon: "bed" },
      { key: "floor", icon: "layers" },
    ],
  };
  assert.deepEqual(
    cardFacts(tags, ui, words).facts,
    [
      { key: "rooms", icon: "bed", text: "3 hab." },
      { key: "floor", icon: "layers", text: "Planta: 2" },
    ],
  );
});

test("the chips leave out the facts and the hidden tags, three of them unless the section says", () => {
  const ui = { cardFacts: [{ key: "rooms", icon: "bed" }], cardHides: ["operation", "features"] };
  assert.deepEqual(
    cardFacts(tags, ui, words).chips.map((c) => c.key),
    ["floor", "energy", "garage"],
  );
  assert.deepEqual(cardFacts(tags, { ...ui, cardChips: 0 }, words).chips, []);
});
