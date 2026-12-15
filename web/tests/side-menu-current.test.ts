import assert from "node:assert/strict";
import { test } from "node:test";

import { currentSection } from "@/lib/side-menu";

const sections = [
  { key: "servicios", href: "/ua/posluhy" },
  { key: "legal", href: "/ua/posluhy/yurydychni" },
  { key: "empleo", href: "/ua/robota" },
];

test("an adviser's page lights the advisers only, not the services around them", () => {
  assert.equal(currentSection(sections, "/ua/posluhy/yurydychni")?.key, "legal");
  assert.equal(currentSection(sections, "/ua/posluhy/yurydychni/nie")?.key, "legal");
});

test("a service page lights the services", () => {
  assert.equal(currentSection(sections, "/ua/posluhy/elektryka")?.key, "servicios");
  assert.equal(currentSection(sections, "/ua/posluhy")?.key, "servicios");
});

test("a page outside every section lights none, and a shared start of a word is no match", () => {
  assert.equal(currentSection(sections, "/ua"), null);
  assert.equal(currentSection(sections, "/ua/robotax"), null);
});
