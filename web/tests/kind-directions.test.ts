import assert from "node:assert/strict";
import { test } from "node:test";

import { buildDirections, chosenDirection, listMixesKinds, sectionHref, shownBlocks } from "@/lib/kind-directions";
import { type ListState, makeLinker } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import type { SectionUi } from "@/lib/sections";
import type { CategoryNode, FacetGroup, SearchResponse } from "@/lib/types";

const kind = (es: string): CategoryNode => ({
  id: es.length * 1000 + es.charCodeAt(0),
  slug: `${es}-loc`,
  slugs: { es, en: es, pt: es, fr: es, de: es, uk: es, ru: es },
  name: es.toUpperCase(),
  icon: null,
  synonyms: [],
  children: [],
});

const named = (es: string) => ({ key: es, slug: `${es}-loc`, name: es.toUpperCase() });

const facet = (key: string, values: [string, number][]): FacetGroup => ({
  key,
  tier: 2,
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
  tilePhotos: { dir: "motor", kinds: ["coches"] },
  directions: {
    dir: "motor",
    blocks: ["place", "posted"],
    list: [
      { key: "vehiculos", icon: "car", kinds: ["coches", "motos", "camiones"], blocks: ["a.brand", "price", "place"] },
      { key: "maquinaria", icon: "tractor", kinds: ["agricola"] },
      { key: "recambios", icon: "cog", kinds: ["recambios"], filter: "a.part_kind" },
    ],
  },
};
const categories = ["coches", "motos", "camiones", "agricola", "recambios"].map(kind);
const counts = { coches: 5, motos: 2, camiones: 0, agricola: 0, recambios: 3 };

const section: ListState = { section: named("motor"), sector: null, profession: null, feature: null, location: null };
const on = (es: string): ListState => ({ ...section, sector: named(es) });

function build(state: ListState, pairs: Pairs = [], facets: FacetGroup[] = []) {
  return buildDirections({
    ui,
    categories,
    data: { categories: [], facets, category_counts: counts } as unknown as SearchResponse,
    pairs,
    state,
    link: makeLinker("es", state),
    labels: { direction: (key) => `dir:${key}`, facetValue: (group, value) => `${group.key}=${value}` },
  })!;
}

test("a section without directions has no model", () => {
  assert.equal(buildDirections({ ui: {}, categories, data: {} as SearchResponse, pairs: [], state: section, link: makeLinker("es", section), labels: { direction: String, facetValue: String } }), null);
});

test("on the section's page no direction is open and an empty one is hidden", () => {
  const model = build(section, [["q", "rojo"], ["page", "2"]]);
  assert.deepEqual(model.cards.map((c) => c.key), ["vehiculos", "recambios"]);
  assert.equal(model.open, null);
  // a direction of several kinds chooses those with ads together, keeping the words, not the page
  assert.equal(model.cards[0].href, "/es/motor-loc?kinds=coches,motos&q=rojo");
  // a direction of one kind is that kind's page
  assert.equal(model.cards[1].href, "/es/motor-loc/recambios-loc?q=rojo");
  assert.equal(model.cards[0].photo, "/kinds/motor/directions/vehiculos.webp");
});

test("a direction opens its kinds with ads; its card closes it, dropping a kind's fields", () => {
  const model = build(section, [["kinds", "coches,motos"], ["a.brand", "bmw"], ["sort", "price_asc"]]);
  assert.equal(model.cards[0].on, true);
  assert.equal(model.cards[0].href, "/es/motor-loc?sort=price_asc");
  assert.equal(model.open?.key, "vehiculos");
  // a make is chosen, so the counts hide nothing (camiones has none)
  assert.deepEqual(model.open?.tiles.map((t) => [t.key, t.on, t.count]), [["coches", false, 5], ["motos", false, 2], ["camiones", false, 0]]);
  assert.equal(model.open?.tiles[0].href, "/es/motor-loc/coches-loc?a.brand=bmw&sort=price_asc");
  assert.equal(model.open?.tiles[0].photo, "/kinds/motor/coches.webp");
  assert.equal(model.open?.tiles[1].photo, undefined);
});

test("a kind shown alone is on, and goes back to its whole direction", () => {
  const model = build(on("motos"));
  assert.equal(model.cards[0].on, true);
  const motos = model.open!.tiles.find((t) => t.key === "motos")!;
  assert.equal(motos.on, true);
  assert.equal(motos.href, "/es/motor-loc?kinds=coches,motos");
});

test("a one-kind direction lists that kind's values of its filter, the empty ones left out", () => {
  const model = build(on("recambios"), [["a.part_kind", "brakes"]], [facet("a.part_kind", [["brakes", 2], ["glass", 0], ["mirrors", 1]])]);
  assert.equal(model.open?.key, "recambios");
  assert.deepEqual(model.open?.tiles.map((t) => [t.key, t.on]), [["a.part_kind:brakes", true], ["a.part_kind:mirrors", false]]);
  assert.equal(model.open?.tiles[1].photo, "/kinds/motor/part_kind/mirrors.webp");
  assert.deepEqual(Object.keys(model.open!.searchIndex), ["a.part_kind:brakes", "a.part_kind:mirrors"]);
  // closing the parts lets go of the kind of part too
  assert.equal(model.cards.find((c) => c.key === "recambios")?.href, "/es/motor-loc");
});

test("filter blocks: what all share on the section, the direction's with it chosen, all for one kind", () => {
  assert.deepEqual([...shownBlocks(ui, section, [])!], ["place", "posted"]);
  assert.deepEqual([...shownBlocks(ui, section, [["kinds", "coches,motos"]])!], ["a.brand", "price", "place"]);
  assert.equal(shownBlocks(ui, on("coches"), []), null);
  assert.equal(shownBlocks({}, section, []), null);
});

test("cards name their kind while the list mixes kinds", () => {
  assert.equal(listMixesKinds(ui, section, []), true);
  assert.equal(listMixesKinds(ui, section, [["kinds", "coches,motos"]]), true);
  assert.equal(listMixesKinds(ui, on("coches"), []), false);
  assert.equal(listMixesKinds({}, section, []), false);
});

test("a kind alone in its direction goes back to the section, not to itself", () => {
  // camiones has no ads and coches is the only other kind: with coches gone too, motos is all there is
  const model = buildDirections({
    ui,
    categories,
    data: { categories: [], facets: [], category_counts: { ...counts, coches: 0 } } as unknown as SearchResponse,
    pairs: [],
    state: on("motos"),
    link: makeLinker("es", on("motos")),
    labels: { direction: (key) => `dir:${key}`, facetValue: (group, value) => `${group.key}=${value}` },
  })!;
  assert.deepEqual(model.open?.tiles.map((t) => t.key), ["motos"]);
  assert.equal(model.open?.tiles[0].href, "/es/motor-loc");
});

test("a kind's own filter does not hide the ways to the other kinds", () => {
  // a make chosen on Coches counts the parts as none, though the make would not apply to them
  const model = buildDirections({
    ui,
    categories,
    data: { categories: [], facets: [], category_counts: { coches: 2, motos: 0, camiones: 0, agricola: 0, recambios: 0 } } as unknown as SearchResponse,
    pairs: [["a.brand", "bmw"]],
    state: on("coches"),
    link: makeLinker("es", on("coches")),
    labels: { direction: (key) => `dir:${key}`, facetValue: (group, value) => `${group.key}=${value}` },
  })!;
  assert.deepEqual(model.cards.map((c) => c.key), ["vehiculos", "maquinaria", "recambios"]);
  assert.deepEqual(model.open?.tiles.map((t) => t.key), ["coches", "motos", "camiones"]);
});

test("kinds making up a direction are one chip that goes back to the section", () => {
  assert.equal(chosenDirection(ui, ["coches", "motos"])?.key, "vehiculos");
  // one kind is its own chip; kinds of two directions are not a direction
  assert.equal(chosenDirection(ui, ["coches"]), null);
  assert.equal(chosenDirection(ui, ["coches", "recambios"]), null);
  assert.equal(chosenDirection({}, ["coches", "motos"]), null);
  const href = sectionHref(
    [["kinds", "coches,motos"], ["q", "diesel"], ["a.brand", "seat"], ["price", "1-9"], ["page", "2"]],
    makeLinker("es", section),
  );
  assert.ok(href.includes("q=diesel") && !/kinds|brand|price|page/.test(href), href);
});
