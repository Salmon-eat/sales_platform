import assert from "node:assert/strict";
import { test } from "node:test";

import { savedView, saveView } from "@/lib/list-view";

function memory(start: Record<string, string> = {}) {
  const data = { ...start };
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), data };
}

test("each section keeps its own look; a list until the visitor picks the grid", () => {
  const storage = memory();
  assert.equal(savedView(storage, "inmobiliaria"), "list");
  saveView(storage, "inmobiliaria", "grid");
  assert.equal(savedView(storage, "inmobiliaria"), "grid");
  assert.equal(savedView(storage, "motor"), "list");
});

test("a spoilt or missing storage falls back to the list", () => {
  assert.equal(savedView(memory({ "bazarcito:list-view": "{oops" }), "inmobiliaria"), "list");
  assert.equal(savedView(null, "inmobiliaria"), "list");
  assert.doesNotThrow(() => saveView(null, "inmobiliaria", "grid"));
});
