import assert from "node:assert/strict";
import { test } from "node:test";

import { buildDirections, listMixesKinds, openDirection, rowFields, sectionHref, shownBlocks } from "@/lib/kind-directions";
import { type ListState, makeLinker } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import type { SectionUi } from "@/lib/sections";
import type { AttributeDef, CategoryNode, FacetGroup, SearchResponse } from "@/lib/types";

const field = (key: string, values: string[]): AttributeDef => ({
  key,
  type: "enum",
  label: key,
  unit: null,
  options: values.map((value) => ({ value, label: value.toUpperCase() })),
  filterable: true,
  facet_order: 0,
  required: false,
  seo_indexable: false,
  defined_on: null,
});

const kind = (es: string, attributes: AttributeDef[] = []): CategoryNode => ({
  id: es.length * 1000 + es.charCodeAt(0),
  slug: `${es}-loc`,
  slugs: { es, en: es, pt: es, fr: es, de: es, uk: es, ru: es },
  name: es.toUpperCase(),
  icon: `${es}-icon`,
  synonyms: [],
  attributes,
  children: [],
});

const named = (es: string) => ({ key: es, slug: `${es}-loc`, name: es.toUpperCase() });

const facet = (key: string, values: [string, number][]): FacetGroup => ({
  key,
  tier: 3,
  label: null,
  type: "multi",
  values: values.map(([value, count]) => ({ value, count, label: null })),
  unit: null,
  min: null,
  max: null,
  chosen_from: null,
  chosen_to: null,
});

const ui: SectionUi = {
  directions: {
    dir: "motor",
    blocks: ["place", "posted"],
    list: [
      { kind: "coches", filter: "a.body" },
      { kind: "motos", filter: "a.moto_type" },
      { kind: "camiones", filter: "a.truck_type" },
      { kind: "recambios", filter: "a.part_kind" },
    ],
  },
};
const categories = [
  kind("coches", [field("body", ["sedan", "cabrio", "suv"])]),
  kind("motos", [field("moto_type", ["scooter"])]),
  kind("camiones", [field("truck_type", ["tractora"])]),
  kind("recambios", [field("part_kind", ["brakes", "glass", "mirrors"])]),
];
const counts = { coches: 5, motos: 2, camiones: 0, recambios: 3 };

const section: ListState = { section: named("motor"), sector: null, profession: null, feature: null, location: null };
const on = (es: string): ListState => ({ ...section, sector: named(es) });

function build(state: ListState, pairs: Pairs = [], facets: FacetGroup[] = [], kindCounts: Record<string, number> = counts) {
  return buildDirections({
    ui,
    categories,
    data: { categories: [], facets, category_counts: kindCounts } as unknown as SearchResponse,
    pairs,
    state,
    link: makeLinker("es", state),
    allLabel: "ALL",
  })!;
}

test("a section without directions has no model", () => {
  const data = {} as SearchResponse;
  assert.equal(buildDirections({ ui: {}, categories, data, pairs: [], state: section, link: makeLinker("es", section), allLabel: "ALL" }), null);
});

test("on the section's page every kind is a card named and pictured as itself, the empty ones last", () => {
  const model = build(section, [["q", "rojo"], ["page", "2"]]);
  assert.deepEqual(model.cards.map((c) => c.key), ["coches", "motos", "recambios", "camiones"]);
  assert.equal(model.open, null);
  const cars = model.cards[0];
  assert.deepEqual([cars.label, cars.icon, cars.photo, cars.on], ["COCHES", "coches-icon", "/kinds/motor/coches.webp", false]);
  // a card is its kind's page, keeping the words, not the page number
  assert.equal(cars.href, "/es/motor-loc/coches-loc?q=rojo");
});

test("a kind's card opens a row: all of it first, then every type, those without ads last", () => {
  const model = build(on("coches"), [["sort", "price_asc"]], [facet("a.body", [["suv", 4], ["cabrio", 1]])]);
  assert.equal(model.cards[0].on, true);
  // the open card goes back to the section
  assert.equal(model.cards[0].href, "/es/motor-loc?sort=price_asc");
  assert.equal(model.open?.label, "COCHES");
  assert.deepEqual(
    model.open?.tiles.map((t) => [t.key, t.label, t.count, t.on]),
    [
      ["a.body:", "ALL", undefined, true],
      ["a.body:cabrio", "CABRIO", 1, false],
      ["a.body:suv", "SUV", 4, false],
      ["a.body:sedan", "SEDAN", 0, false],
    ],
  );
  const sedan = model.open!.tiles.find((t) => t.key === "a.body:sedan")!;
  assert.equal(sedan.photo, "/kinds/motor/body/sedan.webp");
  assert.equal(sedan.href, "/es/motor-loc/coches-loc?a.body=sedan&sort=price_asc");
  assert.equal(model.open!.tiles[0].photo, "/kinds/motor/coches.webp");
  assert.deepEqual(Object.keys(model.open!.searchIndex).sort(), ["a.body:cabrio", "a.body:sedan", "a.body:suv"]);
});

test("a chosen type is on, its tile lets it go, and 'all' drops the type with the page number", () => {
  const model = build(on("recambios"), [["a.part_kind", "brakes"], ["page", "3"]], [facet("a.part_kind", [["brakes", 2], ["mirrors", 1]])]);
  const [all, brakes] = model.open!.tiles;
  assert.equal(all.on, false);
  assert.equal(all.href, "/es/motor-loc/recambios-loc");
  assert.deepEqual([brakes.key, brakes.on], ["a.part_kind:brakes", true]);
  assert.ok(!brakes.href.includes("brakes"), brakes.href);
  // closing the parts lets go of the kind of part too
  assert.equal(model.cards.find((c) => c.key === "recambios")?.href, "/es/motor-loc");
});

test("a kind's own filter does not reorder the ways to the other kinds", () => {
  // a make chosen on Coches counts the parts as none, though the make would not apply to them
  const model = build(on("coches"), [["a.brand", "bmw"]], [], { coches: 2, motos: 0, camiones: 0, recambios: 0 });
  assert.deepEqual(model.cards.map((c) => c.key), ["coches", "motos", "camiones", "recambios"]);
});

test("only one kind opens its direction", () => {
  assert.equal(openDirection(ui.directions!, ["motos"])?.kind, "motos");
  assert.equal(openDirection(ui.directions!, ["coches", "motos"]), null);
  assert.equal(openDirection(ui.directions!, []), null);
});

test("filter blocks: what all share on the section, all of them for one kind", () => {
  assert.deepEqual([...shownBlocks(ui, section, [])!], ["place", "posted"]);
  assert.deepEqual([...shownBlocks(ui, section, [["kinds", "coches,motos"]])!], ["place", "posted"]);
  assert.equal(shownBlocks(ui, on("coches"), []), null);
  assert.equal(shownBlocks({}, section, []), null);
});

test("the rows' type fields are known to the filter column", () => {
  assert.deepEqual(rowFields(ui), ["a.body", "a.moto_type", "a.truck_type", "a.part_kind"]);
  assert.deepEqual(rowFields({}), []);
});

test("cards name their kind while the list mixes kinds", () => {
  assert.equal(listMixesKinds(ui, section, []), true);
  assert.equal(listMixesKinds(ui, section, [["kinds", "coches,motos"]]), true);
  assert.equal(listMixesKinds(ui, on("coches"), []), false);
  assert.equal(listMixesKinds({}, section, []), false);
});

test("the section's page keeps the words but not the kinds, a kind's fields, the price or the page", () => {
  const href = sectionHref(
    [["kinds", "coches,motos"], ["q", "diesel"], ["a.brand", "seat"], ["price", "1-9"], ["page", "2"]],
    makeLinker("es", section),
  );
  assert.ok(href.includes("q=diesel") && !/kinds|brand|price|page/.test(href), href);
});
