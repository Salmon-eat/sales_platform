import { chosenKinds, KINDS_PARAM, kindPlaces } from "@/lib/kind-choice";
import { foldWords, type KindIndex } from "@/lib/kind-search";
import type { Tile } from "@/lib/kind-tiles";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import { get, type Pairs, setParam } from "@/lib/search-url";
import type { Direction, Directions, SectionUi } from "@/lib/sections";
import { categoryKey, emptyLast } from "@/lib/taxonomy";
import type { CategoryNode, SearchResponse } from "@/lib/types";

/** One of the big cards: a kind of the section, open (its row of types shown under it) or not. */
export type DirectionCard = { key: string; href: string; label: string; icon: string | null; photo: string; on: boolean };

export type DirectionsModel = {
  cards: DirectionCard[];
  /** the open kind's row: "all of them", then every value of its type field, those without ads last */
  open: { key: string; label: string; icon: string | null; tiles: Tile[]; searchIndex: KindIndex } | null;
};

type Input = {
  ui: SectionUi;
  categories: CategoryNode[];
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
  /** the words of the first tile, which lets go of the type ("All") */
  allLabel: string;
};

/** The kinds the page shows now: the one in its path, or those chosen together in the query. */
export function pageKinds(state: ListState, pairs: Pairs): string[] {
  return chosenKinds([state.sector?.key], pairs, new Map());
}

/** The direction of the one kind the page shows; none on the section's own page or for several kinds. */
export function openDirection(directions: Directions, kinds: string[]): Direction | null {
  return kinds.length === 1 ? (directions.list.find((d) => d.kind === kinds[0]) ?? null) : null;
}

/** The section's own page from here: the words, the place and the sort stay; the kinds, the page, a kind's
 * fields and the price go (the section's page filters only by what every ad shares). */
export function sectionHref(pairs: Pairs, link: Linker): string {
  const rest = setParam(setParam(pairs, KINDS_PARAM, null), "page", null);
  return link({ sector: null, profession: null }, rest.filter(([k]) => !k.startsWith("a.") && k !== "price"));
}

/**
 * The filter blocks a page with directions shows: every block once one kind is chosen, otherwise only
 * what every ad of the section shares (null: no limit).
 */
export function shownBlocks(ui: SectionUi, state: ListState, pairs: Pairs): Set<string> | null {
  const directions = ui.directions;
  if (!directions || pageKinds(state, pairs).length === 1) return null;
  return new Set(directions.blocks);
}

/** The fields whose values are the rows of types under the cards: the filter column leaves them out. */
export function rowFields(ui: SectionUi): string[] {
  return ui.directions?.list.map((d) => d.filter) ?? [];
}

/**
 * The big photo cards of a section's kinds and the row of types of the open one, as data (the client's
 * Motor structure, 2026-12-18): a card opens its kind, a second click goes back to the section; the row
 * starts with "all" and offers every type the field knows, the ones without ads at the end.
 */
export function buildDirections({ ui, categories, data, pairs, state, link, allLabel }: Input): DirectionsModel | null {
  const directions = ui.directions;
  if (!directions) return null;
  const counts = data.category_counts ?? {};
  const open = openDirection(directions, pageKinds(state, pairs));
  const byKey = new Map(categories.map((c) => [categoryKey(c), c]));
  const places = kindPlaces(categories, "sector");
  // the words, the place and the sort stay; the page number does not, nor the kinds chosen before
  const rest = setParam(setParam(pairs, KINDS_PARAM, null), "page", null);
  const section = sectionHref(pairs, link);
  const photo = (kind: string) => `/kinds/${directions.dir}/${kind}.webp`;
  // a kind's own filter (a car make) counts the other kinds as empty although it would not apply to them:
  // while one is on, the counts do not reorder the ways to another kind
  const ownFilter = pairs.some(([k]) => k.startsWith("a."));
  const known = directions.list.filter((d) => byKey.has(d.kind));
  const listed = ownFilter ? known : emptyLast(known, (d) => counts[d.kind]);

  const cards = listed.map((d): DirectionCard => {
    const node = byKey.get(d.kind)!;
    const on = d === open;
    const alone = places.get(d.kind)?.alone;
    return {
      key: d.kind,
      href: on ? section : alone ? link(alone, rest) : link({ sector: null, profession: null }, setParam(rest, KINDS_PARAM, d.kind)),
      label: node.name,
      icon: node.icon,
      photo: photo(d.kind),
      on,
    };
  });

  if (!open) return { cards, open: null };
  const node = byKey.get(open.kind)!;
  const field = open.filter;
  const attribute = field.replace(/^a\./, "");
  const options = node.attributes?.find((a) => a.key === attribute)?.options ?? [];
  const ads = new Map((data.facets.find((g) => g.key === field)?.values ?? []).map((v) => [v.value, v.count]));
  const facets = makeFacetLinks(link, state, pairs);
  const anyOn = options.some((o) => facets.active(field, o.value, "multi"));
  const searchIndex: KindIndex = {};
  const all: Tile = {
    key: `${field}:`,
    href: link({}, setParam(setParam(pairs, field, null), "page", null)),
    label: allLabel,
    icon: null,
    photo: photo(open.kind),
    on: !anyOn,
  };
  // the owner's rule: a type tapped once is chosen, tapped again let go; several stay chosen together
  const types = emptyLast(options, (o) => ads.get(o.value)).map((o): Tile => {
    const key = `${field}:${o.value}`;
    searchIndex[key] = foldWords([o.label]);
    return {
      key,
      choice: key,
      href: facets.href(field, o.value, "multi"),
      label: o.label,
      icon: null,
      photo: `/kinds/${directions.dir}/${attribute}/${o.value}.webp`,
      on: facets.active(field, o.value, "multi"),
      nofollow: true,
      count: ads.get(o.value) ?? 0,
    };
  });
  return { cards, open: { key: open.kind, label: node.name, icon: node.icon, tiles: [all, ...types], searchIndex } };
}

/** Whether a list mixes ads of several kinds, so each card names its own (Motor's section page). */
export function listMixesKinds(ui: SectionUi, state: ListState, pairs: Pairs): boolean {
  return Boolean(ui.directions) && (!state.sector || Boolean(get(pairs, KINDS_PARAM)));
}
