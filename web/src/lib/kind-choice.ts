/** Choosing kinds on a list page: one kind alone lives in the path (a page of its own for search engines),
 * two or more in the query (?kinds=, by Spanish slug). A second click lets a kind go. */
import type { ListPatch, Linker, ListState } from "./list-url";
import { get, type Pairs, setParam } from "./search-url";
import { offeredKinds } from "./sections";
import { categoryKey } from "./taxonomy";
import type { CategoryNode } from "./types";

export const KINDS_PARAM = "kinds";

/** A kind as a choice switched on the page: its tile, its line in the catalogue and in the filters panel. */
export const kindChoice = (key: string) => `kind:${key}`;

/** Where a kind goes when it is the only one chosen, and the kind it sits inside (rooms for single rooms). */
export type KindPlace = { alone: ListPatch; parent: string | null };
type NamedPlace = KindPlace & { name: string };

/** The kinds chosen now: those in the path and those in the query, the most exact winning: a kind whose
 * own kinds are chosen (rooms, with single and shared rooms ticked) only holds them, it is no choice. */
export function chosenKinds(inPath: (string | null | undefined)[], pairs: Pairs, places: Map<string, KindPlace>): string[] {
  const listed = get(pairs, KINDS_PARAM)?.split(",").filter(Boolean) ?? [];
  const all = [...new Set([...inPath.filter((k): k is string => Boolean(k)), ...listed])];
  return all.filter((k) => !all.some((other) => places.get(other)?.parent === k));
}

/** The kinds after one click: on goes off (with the kinds inside it), off goes on; a kind inside a chosen
 * one adds nothing, since the outer kind already holds its ads. */
export function toggleKind(chosen: string[], key: string, places: Map<string, KindPlace>): string[] {
  const parent = (k: string) => places.get(k)?.parent ?? null;
  if (chosen.includes(key)) return chosen.filter((k) => k !== key && parent(k) !== key);
  const next = [...chosen, key];
  return next.filter((k) => !next.includes(parent(k) ?? ""));
}

type KindLinksInput = {
  link: Linker;
  pairs: Pairs;
  chosen: string[];
  places: Map<string, KindPlace>;
  /** the page with no kind of this level chosen */
  none: ListPatch;
};

export function makeKindLinks({ link, pairs, chosen, places, none }: KindLinksInput) {
  const rest = setParam(pairs, KINDS_PARAM, null);
  return {
    on: (key: string) => chosen.includes(key),
    href(key: string): string {
      const next = toggleKind(chosen, key, places);
      const alone = next.length === 1 ? places.get(next[0])?.alone : undefined;
      if (!next.length) return link(none, rest);
      if (alone) return link({ ...none, ...alone }, rest);
      return link(none, setParam(rest, KINDS_PARAM, [...next].sort().join(",")));
    },
  };
}

/** Every kind a visitor can choose on a list page, by key: the section's kinds and the kinds inside them
 * (single rooms under rooms), or a category page's own kinds (the drivers' specialities). */
export function kindPlaces(categories: CategoryNode[], level: "sector" | "profession"): Map<string, NamedPlace> {
  const named = (c: CategoryNode) => ({ key: categoryKey(c), slug: c.slug, name: c.name });
  const place = (c: CategoryNode, alone: ListPatch, parent: string | null): [string, NamedPlace] => [categoryKey(c), { alone, parent, name: c.name }];
  return new Map(
    categories.flatMap((c) => [
      place(c, level === "sector" ? { sector: named(c), profession: null } : { profession: named(c) }, null),
      ...(level === "sector" ? offeredKinds(c.children ?? []).map((k) => place(k, { sector: named(c), profession: named(k) }, categoryKey(c))) : []),
    ]),
  );
}

/** The kinds the search lists beside the results (the section's kinds, or the chosen kind's own), each
 * switched on or off: shared by the filters panel and the chips above the results. */
export type ListedKinds = ReturnType<typeof listedKindLinks>;

export function listedKindLinks(categories: CategoryNode[], state: ListState, link: Linker, pairs: Pairs) {
  const sector = state.sector && categories.find((c) => categoryKey(c) === state.sector?.key);
  // every kind the search may list, a retired one with older ads too
  const places = sector ? kindPlaces(sector.children ?? [], "profession") : kindPlaces(categories, "sector");
  const chosen = chosenKinds([state.profession?.key], pairs, places);
  const links = makeKindLinks({ link, pairs, chosen, places, none: state.sector ? { profession: null } : { sector: null } });
  return {
    /** the kinds chosen together in the query, with their names */
    listed: chosenKinds([], pairs, places).flatMap((key) => {
      const place = places.get(key);
      return place ? [{ key, name: place.name }] : [];
    }),
    // a kind with no kinds inside lists itself: a click lets it go
    href: (key: string) => (state.sector?.key === key && !state.profession ? link({ sector: null }, pairs) : links.href(key)),
  };
}
