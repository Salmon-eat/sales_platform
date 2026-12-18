import assert from "node:assert/strict";
import { test } from "node:test";

import { newsletterView, resultOf } from "@/lib/newsletter";

test("a letter's link waits for its button; a broken token is not taken", () => {
  assert.deepEqual(newsletterView({ confirm: "confirm.7.1734.abcDEF_-x" }), {
    type: "link",
    action: "confirm",
    token: "confirm.7.1734.abcDEF_-x",
  });
  assert.equal(newsletterView({ unsubscribe: "unsubscribe.7.1.sig_sig_sig" }).type, "link");
  assert.deepEqual(newsletterView({ confirm: "<script>" }), { type: "about" });
  assert.deepEqual(newsletterView({ confirm: ["a", "b"] }), { type: "about" });
});

test("after the button the page says how it went, and only in known words", () => {
  assert.deepEqual(newsletterView({ done: "left" }), { type: "result", result: "left" });
  assert.deepEqual(newsletterView({ done: "hacked" }), { type: "about" });
  assert.deepEqual(newsletterView({}), { type: "about" });
  assert.equal(resultOf("confirm", true), "confirmed");
  assert.equal(resultOf("unsubscribe", true), "left");
  assert.equal(resultOf("confirm", false), "expired");
});
