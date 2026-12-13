/** Choosing kinds on a list page: one kind alone lives in the path (a page of its own for search engines),
 * two or more in the query (?kinds=, by Spanish slug). A second click lets a kind go. */
import type { ListPatch, Linker, ListState } from "./list-url";
import { get, type Pairs, setParam } from "./search-url";
import type { NamedSlug } from "./types";

export const KINDS_PARAM = "kinds";

/** Where a kind goes when it is the only one chosen, and the kind it sits inside (rooms for single rooms). */
export type KindPlace = { alone: ListPatch; parent: string | null };

/** The kinds chosen now: those in the path, and those in the query. */
export function chosenKinds(inPath: (string | null | undefined)[], pairs: Pairs): string[] {
  const listed = get(pairs, KINDS_PARAM)?.split(",").filter(Boolean) ?? [];
  return [...new Set([...inPath.filter((k): k is string => Boolean(k)), ...listed])];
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

/** The kinds the search lists beside the results (the sectors, or the chosen sector's professions), each
 * switched on or off: shared by the filters panel and the chips above the results. */
export function listedKindLinks(listed: NamedSlug[], state: ListState, link: Linker, pairs: Pairs) {
  const bySector = !state.sector;
  const links = makeKindLinks({
    link,
    pairs,
    chosen: chosenKinds([state.profession?.key], pairs),
    places: new Map(listed.map((c) => [c.key, { alone: bySector ? { sector: c, profession: null } : { profession: c }, parent: null }])),
    none: bySector ? { sector: null } : { profession: null },
  });
  // a sector with no professions lists itself: a click lets it go
  return (key: string) => (state.sector?.key === key && !state.profession ? link({ sector: null }, pairs) : links.href(key));
}
