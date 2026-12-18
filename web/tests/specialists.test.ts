import assert from "node:assert/strict";
import { test } from "node:test";

import { answersOf, directionOfPage, pageListPath, specialistsHref } from "@/lib/specialists";
import type { CategoryNode, RequestDirection, RequestField, Taxonomy } from "@/lib/types";

const field = (key: string, type: RequestField["type"]): RequestField => ({
  key,
  type,
  required: false,
  options: [],
  min: null,
  max: 200,
});

const direction = (key: RequestDirection["key"], page: string): RequestDirection => ({
  key,
  page,
  company: "none",
  shortcuts: [],
  fields: [],
});

test("a page carries the block of the direction that names it, and none of a closed one", () => {
  const open = [direction("drivers", "conductores"), direction("motor", "motor")];
  assert.equal(directionOfPage(open, "motor")?.key, "motor");
  assert.equal(directionOfPage(open, "conductores")?.key, "drivers");
  assert.equal(directionOfPage(open, "inmobiliaria"), undefined);
});

test("the form's address names the direction and, from a shortcut, its first choice", () => {
  assert.equal(specialistsHref("es", "motor"), "/es/solicitar-especialista?d=motor");
  assert.equal(specialistsHref("uk", "realty", "viewing"), "/ua/zaiavka-spetsialistu?d=realty&need=viewing");
});

test("answers are the direction's fields only, numbers as numbers, the empty ones left out", () => {
  const fields = [field("need", "choice"), field("budget", "number"), field("brand", "text"), field("oem", "text")];
  const form: Record<string, string> = { need: "car", budget: "20000", brand: "  BMW ", oem: "  ", extra: "x" };
  assert.deepEqual(
    answersOf(fields, (key) => form[key] ?? ""),
    { need: "car", budget: 20000, brand: "BMW" },
  );
});

const node = (es: string, uk: string, children: CategoryNode[] = []): CategoryNode => ({
  id: es.length,
  slug: es,
  slugs: { es, en: es, pt: es, fr: es, de: es, uk, ru: es },
  name: es,
  icon: null,
  synonyms: [],
  children,
});

const section = (key: string, uk: string, categories: CategoryNode[]): Taxonomy["sections"][number] => ({
  key,
  slug: key,
  slugs: { es: key, en: key, pt: key, fr: key, de: key, uk, ru: key },
  name: key,
  is_enabled: true,
  kind: "listings",
  categories,
});

test("the form goes back to its section's list, or to the category page it belongs to", () => {
  const taxonomy: Taxonomy = {
    sections: [
      section("motor", "transport", []),
      section("empleo", "robota", [node("hosteleria", "hotely"), node("transporte", "transport")]),
    ],
  };
  assert.equal(pageListPath(taxonomy, "uk", "motor"), "/ua/transport");
  assert.equal(pageListPath(taxonomy, "uk", "conductores"), "/ua/robota/transport");
  assert.equal(pageListPath(taxonomy, "es", "inmobiliaria"), "/es");
});
