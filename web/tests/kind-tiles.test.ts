import assert from "node:assert/strict";
import { test } from "node:test";

import { kindPlaces, listedKindLinks, toggleKind } from "@/lib/kind-choice";
import { buildKindTiles, type KindTilesInput } from "@/lib/kind-tiles";
import { type ListState, makeLinker } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import type { SectionUi } from "@/lib/sections";
import type { CategoryNode, FacetGroup, SearchResponse } from "@/lib/types";

const kind = (es: string, extra: Partial<CategoryNode> = {}): CategoryNode => ({
  id: es.length * 1000 + es.charCodeAt(0),
  slug: `${es}-loc`,
  slugs: { es, en: es, pt: es, fr: es, de: es, uk: es, ru: es },
  name: es.toUpperCase(),
  icon: null,
  synonyms: [],
  children: [],
  ...extra,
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

const response = (over: Partial<SearchResponse> = {}): SearchResponse =>
  ({ categories: [], facets: [], category_counts: {}, ...over }) as SearchResponse;

function build(over: Partial<Omit<KindTilesInput, "link" | "labels">> & { ui: SectionUi; categories: CategoryNode[] }) {
  const state: ListState = over.state ?? { section: named("sec"), sector: null, profession: null, feature: null, location: null };
  const pairs: Pairs = over.pairs ?? [];
  // every kind has an ad unless the test says otherwise: a kind without any is left out of the row
  const everyKind = (nodes: CategoryNode[]): string[] => nodes.flatMap((c) => [c.slugs.es, ...everyKind(c.children)]);
  const counts = Object.fromEntries(everyKind(over.categories).map((key) => [key, 1]));
  const data = over.data ?? response();
  return buildKindTiles({
    level: "sector",
    pairs,
    state,
    link: makeLinker("es", state),
    labels: {
      all: "ALL",
      quick: (key) => `quick:${key}`,
      family: (key) => `family:${key}`,
      facetValue: (group, value) => `${group.key}=${value}`,
    },
    ...over,
    data: { ...data, category_counts: { ...counts, ...data.category_counts } },
  });
}

test("a section without a row of tiles has no model", () => {
  assert.equal(build({ ui: {}, categories: [kind("a")] }), null);
});

test("chosen kinds lead, the rest follow, and the section's filters close the row", () => {
  const model = build({
    ui: { kindTiles: [{ choice: ["a.extra", "1"], icon: "star" }], tileKinds: ["c"] },
    categories: [kind("a"), kind("b"), kind("c")],
    data: response({ facets: [facet("a.extra", [["1", 4]])] }),
  });
  assert.deepEqual(
    model?.tiles.map((t) => t.key),
    ["all", "c", "a", "b", "a.extra:1"],
  );
  const filter = model!.tiles.at(-1)!;
  assert.equal(filter.nofollow, true);
  assert.equal(filter.label, "a.extra=1");
  // a section's row counts nothing unless it is a page of specialities or has the short cards
  assert.equal(filter.count, undefined);
  assert.equal(model!.catalogue, null);
});

test("a kind with a tab of its own stays out of the row, even when it is not among the chosen", () => {
  const model = build({
    ui: { kindTiles: [], tileKinds: ["c"], notInRow: ["b"] },
    categories: [kind("a"), kind("b"), kind("c")],
  });
  assert.deepEqual(
    model?.tiles.map((t) => t.key),
    ["all", "c", "a"],
  );
});

test("a long row stands in two rows when the section asks, in one otherwise", () => {
  const categories = [kind("a"), kind("b"), kind("c")];
  assert.equal(build({ ui: { kindTiles: [], tileRows: 2 }, categories })?.rows, 2);
  assert.equal(build({ ui: { kindTiles: [] }, categories })?.rows, 1);
});

test("the drivers' specialities show photos, counts and their families", () => {
  const state: ListState = { section: named("empleo"), sector: named("conductores"), profession: named("p1"), feature: null, location: null };
  const model = build({
    ui: { kindTiles: [], tileKinds: ["p1"], tilePhotos: { dir: "conductores", all: true, kinds: ["p1"] }, menuGroups: [{ key: "transport", kinds: ["p1", "p2"] }] },
    categories: [kind("p1"), kind("p2")],
    level: "profession",
    state,
    data: response({ category_counts: { p1: 3, p2: 1 } }),
  });
  assert.ok(model);
  assert.equal(model.withPhotos, true);
  const [all, p1, p2] = model.tiles;
  assert.equal(all.photo, "/kinds/conductores/todos.webp");
  assert.equal(p1.photo, "/kinds/conductores/p1.webp");
  assert.equal(p2.photo, undefined);
  assert.deepEqual([p1.count, p2.count], [3, 1]);
  assert.deepEqual([all.on, p1.on, p2.on], [false, true, false]);
  assert.deepEqual(model.catalogue, {
    total: 2,
    groups: [
      {
        key: "transport",
        title: "family:transport",
        kinds: [
          { key: "p1", choice: "kind:p1", href: p1.href, name: "P1", icon: null, photo: "/kinds/conductores/p1.webp", count: 3, on: true, inside: false },
          { key: "p2", choice: "kind:p2", href: p2.href, name: "P2", icon: null, photo: undefined, count: 1, on: false, inside: false },
        ],
      },
    ],
  });
});

test("the counts the filters show win over the section's counts", () => {
  const model = build({
    ui: { kindTiles: [], quickTiles: [{ type: "kind", key: "pisos", kind: "a", icon: "x" }] },
    categories: [kind("a")],
    data: response({ category_counts: { a: 10 }, categories: [{ id: 1, slug: "a-loc", key: "a", name: "A", count: 2, selected: false }] }),
  });
  assert.equal(model?.tiles[1].count, 2);
});

const estate: SectionUi = {
  kindTiles: [],
  quickTiles: [
    { type: "kind", key: "habitaciones", kind: "habitaciones", icon: "bed" },
    { type: "filter", key: "obraNueva", choice: ["a.new_build", "1"], icon: "hat" },
    { type: "kind", key: "casas", kind: "individual", icon: "one" },
    { type: "kind", key: "pisos", kind: "missing", icon: "none" },
  ],
  menuGroups: [{ key: "estateRooms", kinds: ["habitaciones"] }],
};
const rooms = kind("habitaciones", { children: [kind("individual"), kind("retired", { open_for_posts: false })] });

test("real estate's short cards: their own words, a kind inside a split kind, a filter, and no unknown kind", () => {
  const model = build({
    ui: estate,
    categories: [rooms],
    data: response({ facets: [facet("a.new_build", [["1", 7]])], category_counts: { habitaciones: 5, individual: 2 } }),
  });
  assert.ok(model);
  assert.deepEqual(
    model.tiles.map((t) => [t.key, t.label, t.count]),
    [
      ["all", "ALL", undefined],
      ["habitaciones", "quick:habitaciones", 5],
      ["a.new_build:1", "quick:obraNueva", 7],
      ["casas", "quick:casas", 2],
    ],
  );
  // the kind inside rooms links under rooms
  assert.match(model.tiles[3].href, /habitaciones-loc\/individual-loc/);
  // the split kind keeps its own link, its open kinds under it; the retired one is not offered
  const kinds = model.catalogue!.groups[0].kinds;
  assert.deepEqual(
    kinds.map((k) => [k.key, k.inside]),
    [
      ["habitaciones", false],
      ["individual", true],
    ],
  );
  assert.equal(model.catalogue!.total, 1);
});

test("'all' lets go of the filter a tile chose and keeps the others", () => {
  const pairs: Pairs = [
    ["a.new_build", "1"],
    ["price_to", "500"],
  ];
  const model = build({ ui: estate, categories: [rooms], pairs, data: response({ facets: [facet("a.new_build", [["1", 7]])] }) });
  const [all, , newBuild] = model!.tiles;
  assert.equal(newBuild.on, true);
  assert.equal(all.on, false);
  assert.ok(!all.href.includes("new_build"));
  assert.ok(all.href.includes("price_to=500"));
});

test("a section's kind link drops the speciality chosen under another kind", () => {
  const state: ListState = { section: named("sec"), sector: named("b"), profession: named("b1"), feature: null, location: null };
  const model = build({ ui: { kindTiles: [] }, categories: [kind("a"), kind("b")], state });
  const a = model!.tiles.find((t) => t.key === "a")!;
  // the two kinds together; the speciality under b is let go
  assert.equal(a.href, "/es/sec-loc?kinds=a,b");
});

test("real estate's photos: on the kinds' cards, on the filter cards that name one, and in the catalogue", () => {
  const ui: SectionUi = {
    ...estate,
    tilePhotos: { dir: "estate", all: true, kinds: ["habitaciones", "individual"] },
    quickTiles: [
      { type: "kind", key: "habitaciones", kind: "habitaciones", icon: "bed" },
      { type: "filter", key: "traspasos", choice: ["a.operation", "transfer"], icon: "deal", photo: "individual" },
      { type: "filter", key: "obraNueva", choice: ["a.new_build", "1"], icon: "hat", photo: "new" },
      { type: "filter", key: "comprar", choice: ["a.operation", "sale"], icon: "key" },
    ],
  };
  const model = build({
    ui,
    categories: [rooms],
    data: response({ facets: [facet("a.operation", [["transfer", 3], ["sale", 4]]), facet("a.new_build", [["1", 7]])] }),
  });
  assert.deepEqual(
    model!.tiles.map((t) => [t.key, t.photo]),
    [
      ["all", "/kinds/estate/todos.webp"],
      ["habitaciones", "/kinds/estate/habitaciones.webp"],
      ["a.operation:transfer", "/kinds/estate/individual.webp"],
      // a filter card's own photo, not a kind's
      ["a.new_build:1", "/kinds/estate/new.webp"],
      // a filter card without a photo keeps its icon
      ["a.operation:sale", undefined],
    ],
  );
  assert.deepEqual(
    model!.catalogue!.groups[0].kinds.map((k) => k.photo),
    ["/kinds/estate/habitaciones.webp", "/kinds/estate/individual.webp"],
  );
});

test("tiles add kinds: one alone in the path, two or more in the query, a second click lets one go", () => {
  const ui: SectionUi = { kindTiles: [] };
  const categories = [kind("cars"), kind("bikes"), kind("vans")];
  const hrefs = (model: ReturnType<typeof build>) => Object.fromEntries(model!.tiles.map((t) => [t.key, t.href]));
  const on = (model: ReturnType<typeof build>) => model!.tiles.filter((t) => t.on).map((t) => t.key);

  const nothing = build({ ui, categories });
  assert.equal(hrefs(nothing).cars, "/es/sec-loc/cars-loc");

  const cars = build({ ui, categories, state: { section: named("sec"), sector: named("cars"), profession: null, feature: null, location: null } });
  assert.deepEqual(on(cars), ["cars"]);
  assert.equal(hrefs(cars).bikes, "/es/sec-loc?kinds=bikes,cars");
  assert.equal(hrefs(cars).cars, "/es/sec-loc");

  const two = build({ ui, categories, pairs: [["kinds", "bikes,cars"]] });
  assert.deepEqual(on(two), ["cars", "bikes"]);
  assert.equal(hrefs(two).vans, "/es/sec-loc?kinds=bikes,cars,vans");
  assert.equal(hrefs(two).bikes, "/es/sec-loc/cars-loc");
  assert.equal(hrefs(two).all, "/es/sec-loc");
});

test("the path's most exact kind is the one chosen: single rooms beside flats, not every room", () => {
  const ui: SectionUi = { kindTiles: [] };
  const rooms = kind("rooms", { children: [kind("single")] });
  const state: ListState = { section: named("sec"), sector: named("rooms"), profession: named("single"), feature: null, location: null };
  const model = build({ ui, categories: [rooms, kind("flats")], state });
  const href = (key: string) => model!.tiles.find((t) => t.key === key)!.href;
  assert.equal(href("flats"), "/es/sec-loc?kinds=flats,single");
  // all rooms hold the single ones: choosing them replaces the narrower choice
  assert.equal(href("rooms"), "/es/sec-loc/rooms-loc");
});

test("a kind inside a chosen one adds nothing; letting the outer one go lets the inner go too", () => {
  const places = kindPlaces([kind("rooms", { children: [kind("single")] }), kind("flats")], "sector");
  assert.deepEqual(toggleKind(["rooms", "flats"], "single", places), ["rooms", "flats"]);
  assert.deepEqual(toggleKind(["single", "flats"], "rooms", places), ["flats", "rooms"]);
  assert.deepEqual(toggleKind(["rooms", "single"], "rooms", places), []);
});

test("the kinds beside the results: the chips name those chosen together, a click lets one go", () => {
  const categories = [kind("cars"), kind("bikes"), kind("vans")];
  const state: ListState = { section: named("sec"), sector: null, profession: null, feature: null, location: null };
  const kinds = listedKindLinks(categories, state, makeLinker("es", state), [["kinds", "bikes,cars"]]);
  assert.deepEqual(kinds.listed, [{ key: "bikes", name: "BIKES" }, { key: "cars", name: "CARS" }]);
  assert.equal(kinds.href("cars"), "/es/sec-loc/bikes-loc");
  assert.equal(kinds.href("vans"), "/es/sec-loc?kinds=bikes,cars,vans");
});

test("a kind whose own kinds are ticked only holds them: rooms with single and shared rooms is no choice", () => {
  const ui: SectionUi = { kindTiles: [] };
  const rooms = kind("rooms", { children: [kind("single"), kind("shared")] });
  const state: ListState = { section: named("sec"), sector: named("rooms"), profession: null, feature: null, location: null };
  const model = build({ ui, categories: [rooms, kind("flats")], state, pairs: [["kinds", "shared,single"]] });
  const tile = (key: string) => model!.tiles.find((t) => t.key === key)!;
  assert.equal(tile("rooms").on, false);
  assert.equal(tile("flats").href, "/es/sec-loc?kinds=flats,shared,single");
});

test("the quick filter searches what the page shows: a kind kept out of the row is not in it", () => {
  const cooks = kind("a", { search_words: ["Alfa", "альфа"], children: [kind("a1", { search_words: ["Кухар"] })] });
  const model = build({ ui: { kindTiles: [], notInRow: ["b"] }, categories: [cooks, kind("b", { search_words: ["Beta"] })] });
  // a match only the hidden kind had would leave nothing on screen and no "nothing found" offer
  assert.deepEqual(Object.keys(model!.searchIndex), ["a"]);
  // a sector answers for the kinds inside it, words folded
  assert.ok(model!.searchIndex.a.includes("кухар"));
});

test("a short card is searched by its own words and its kind's; the catalogue lines by theirs", () => {
  const model = build({ ui: estate, categories: [rooms], data: response({ facets: [facet("a.new_build", [["1", 7]])] }) });
  const index = model!.searchIndex;
  assert.deepEqual(Object.keys(index).sort(), ["a.new_build:1", "casas", "habitaciones", "individual"]);
  assert.deepEqual(index.casas, ["quick:casas", "individual"]);
  assert.deepEqual(index["a.new_build:1"], ["quick:obranueva"]);
});

test("a kind without ads stays in the row and the catalogue, after those with ads", () => {
  const model = build({
    ui: { kindTiles: [], tileKinds: ["p2"], tilePhotos: { dir: "d", kinds: [] }, menuGroups: [{ key: "driversGeneral", kinds: ["p1", "p2", "p3"] }] },
    categories: [kind("p1"), kind("p2"), kind("p3")],
    level: "profession",
    data: response({ category_counts: { p1: 0, p2: 0, p3: 3 } }),
    state: { section: named("sec"), sector: named("transport"), profession: null, feature: null, location: null },
  });
  // p3 has ads and comes first; the empty ones keep their order after it (p2 led the row, p1 follows)
  assert.deepEqual(model?.tiles.map((t) => t.key), ["all", "p3", "p2", "p1"]);
  assert.deepEqual(model?.catalogue?.groups.flatMap((g) => g.kinds.map((k) => k.key)), ["p3", "p1", "p2"]);
  assert.equal(model?.catalogue?.total, 3);
});

test("a filter tile with no ads comes after the one with ads", () => {
  const model = build({
    ui: { kindTiles: [{ choice: ["a.extra", "2"], icon: "star" }, { choice: ["a.extra", "1"], icon: "star" }] },
    categories: [kind("a")],
    data: response({ facets: [facet("a.extra", [["1", 4], ["2", 0]])] }),
  });
  assert.deepEqual(model?.tiles.map((t) => t.key), ["all", "a", "a.extra:1", "a.extra:2"]);
});
