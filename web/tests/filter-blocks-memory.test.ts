import assert from "node:assert/strict";
import { test } from "node:test";

import { blockStates, rememberBlock } from "@/lib/filter-blocks-memory";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

test("each list keeps its own opened and closed blocks", () => {
  const store = memory();
  rememberBlock(store, "empleo", "contract", true);
  rememberBlock(store, "empleo", "place", false);
  rememberBlock(store, "motor", "a.km", true);
  assert.deepEqual(blockStates(store, "empleo"), { contract: true, place: false });
  assert.deepEqual(blockStates(store, "motor"), { "a.km": true });
  assert.deepEqual(blockStates(store, "inmobiliaria"), {});
});

test("broken or foreign data is ignored, not thrown", () => {
  const store = memory();
  store.setItem("filter-blocks:empleo", "{not json");
  assert.deepEqual(blockStates(store, "empleo"), {});
  store.setItem("filter-blocks:empleo", JSON.stringify({ contract: "yes", posted: true }));
  assert.deepEqual(blockStates(store, "empleo"), { posted: true });
  rememberBlock(store, "empleo", "", true);
  assert.deepEqual(blockStates(store, "empleo"), { posted: true });
});
