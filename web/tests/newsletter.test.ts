import assert from "node:assert/strict";
import { test } from "node:test";

import { newsletterView, resultOf } from "@/lib/newsletter";

test("a letter's leave link waits for its button; a broken token is not taken", () => {
  assert.deepEqual(newsletterView({ unsubscribe: "unsubscribe.7.1734.abcDEF_-x" }), {
    type: "leave",
    token: "unsubscribe.7.1734.abcDEF_-x",
  });
  assert.deepEqual(newsletterView({ unsubscribe: "<script>" }), { type: "about" });
  assert.deepEqual(newsletterView({ unsubscribe: ["a", "b"] }), { type: "about" });
  // the old confirming links are not a thing any more
  assert.deepEqual(newsletterView({ confirm: "confirm.7.1734.abcDEF_-x" }), { type: "about" });
});

test("after the button the page says how it went, and only in known words", () => {
  assert.deepEqual(newsletterView({ done: "left" }), { type: "result", result: "left" });
  assert.deepEqual(newsletterView({ done: "hacked" }), { type: "about" });
  assert.deepEqual(newsletterView({}), { type: "about" });
  assert.deepEqual(newsletterView({ done: "confirmed" }), { type: "about" });
  assert.equal(resultOf(true), "left");
  assert.equal(resultOf(false), "expired");
});
