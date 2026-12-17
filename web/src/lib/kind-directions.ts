import { chosenKinds, KINDS_PARAM, kindChoice, kindPlaces } from "@/lib/kind-choice";
import { foldWords, type KindIndex, kindWords } from "@/lib/kind-search";
import type { Tile } from "@/lib/kind-tiles";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import type { DirectionKey } from "@/lib/message-keys";
import { get, type Pairs, setParam } from "@/lib/search-url";
import type { Direction, Directions, SectionUi } from "@/lib/sections";
import { categoryKey, emptyLast } from "@/lib/taxonomy";
import type { CategoryNode, FacetGroup, SearchResponse } from "@/lib/types";

/** One of the big cards: a direction of the catalogue, open (its row shown under it) or not. */
export type DirectionCard = { key: DirectionKey; href: string; label: string; icon: string; photo: string; on: boolean };

export type DirectionsModel = {
  cards: DirectionCard[];
  /** the open direction's row: its kinds, or a one-kind direction's values of its filter (the parts) */
  open: { key: DirectionKey; label: string; tiles: Tile[]; searchIndex: KindIndex } | null;
};

export type DirectionsLabels = {
  direction: (key: DirectionKey) => string;
  facetValue: (group: FacetGroup, value: string, label: string | null) => string;
};

type Input = {
  ui: SectionUi;
  categories: CategoryNode[];
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
  labels: DirectionsLabels;
};

/** The kinds the page shows now: the one in its path, or those chosen together in the query. */
export function pageKinds(state: ListState, pairs: Pairs): string[] {
  return chosenKinds([state.sector?.key], pairs, new Map());
}

/** The direction holding every kind the page shows; none on the section's own page. */
export function openDirection(directions: Directions, kinds: string[]): Direction | null {
  if (!kinds.length) return null;
  return directions.list.find((d) => kinds.every((k) => d.kinds.includes(k))) ?? null;
}

/** The direction several kinds chosen together make up (Vehículos' six): named once, not kind by kind. */
export function chosenDirection(ui: SectionUi, kinds: string[]): Direction | null {
  return ui.directions && kinds.length > 1 ? openDirection(ui.directions, kinds) : null;
}

/** The section's own page from here: the words, the place and the sort stay; the kinds, the page, a kind's
 * fields and the price go (the section's page filters only by what every ad shares). */
export function sectionHref(pairs: Pairs, link: Linker): string {
  const rest = setParam(setParam(pairs, KINDS_PARAM, null), "page", null);
  return link({ sector: null, profession: null }, rest.filter(([k]) => !k.startsWith("a.") && k !== "price"));
}

/**
 * The filter blocks a page with directions shows: on the section's page only what every ad shares, with a
 * direction chosen what its kinds share, and every block once one kind is chosen (null: no limit).
 */
export function shownBlocks(ui: SectionUi, state: ListState, pairs: Pairs): Set<string> | null {
  const directions = ui.directions;
  if (!directions) return null;
  const kinds = pageKinds(state, pairs);
  if (kinds.length === 1) return null;
  const open = openDirection(directions, kinds);
  return new Set(open ? (open.blocks ?? directions.blocks) : directions.blocks);
}

/**
 * The big cards over a section's kinds and the row of the open one, as data (the owner's mock-up, master
 * spec 1.2): a card opens its direction, a second click closes it; a kind in the row opens alone, a second
 * click goes back to the whole direction. Only what has ads is shown, and what is chosen.
 */
export function buildDirections({ ui, categories, data, pairs, state, link, labels }: Input): DirectionsModel | null {
  const directions = ui.directions;
  if (!directions) return null;
  const counts = data.category_counts ?? {};
  const kinds = pageKinds(state, pairs);
  const open = openDirection(directions, kinds);
  const byKey = new Map(categories.map((c) => [categoryKey(c), c]));
  const places = kindPlaces(categories, "sector");
  // the words, the place and the sort stay; the page number does not, nor the kinds chosen before
  const rest = setParam(setParam(pairs, KINDS_PARAM, null), "page", null);
  // a kind's own filter (a car make) counts the other kinds as empty although it would not apply to them:
  // while one is on, the counts do not reorder the ways to another kind
  const ownFilter = pairs.some(([k]) => k.startsWith("a."));
  const shown = (d: Direction) => {
    const known = d.kinds.filter((k) => byKey.has(k));
    return ownFilter ? known : emptyLast(known, (k) => counts[k]);
  };
  const scope = (keys: string[]) => {
    const alone = keys.length === 1 ? places.get(keys[0])?.alone : undefined;
    if (alone) return link(alone, rest);
    return link({ sector: null, profession: null }, setParam(rest, KINDS_PARAM, [...keys].sort().join(",")));
  };
  const section = sectionHref(pairs, link);

  const cards = directions.list.flatMap((d): DirectionCard[] => {
    const keys = shown(d);
    if (!keys.length) return [];
    const on = d === open;
    return [
      {
        key: d.key,
        href: on ? section : scope(keys),
        label: labels.direction(d.key),
        icon: d.icon,
        photo: `/kinds/${directions.dir}/directions/${d.key}.webp`,
        on,
      },
    ];
  });

  if (!open) return { cards, open: null };
  const photo = (name: string) => (ui.tilePhotos?.kinds.includes(name) ? `/kinds/${ui.tilePhotos.dir}/${name}.webp` : undefined);
  const searchIndex: KindIndex = {};
  let tiles: Tile[];
  if (open.filter) {
    // a one-kind direction (the parts): its row is the kinds of part, each a filter of that kind's page
    const group = data.facets.find((g) => g.key === open.filter);
    const facets = makeFacetLinks(link, state, pairs);
    const attribute = open.filter.replace(/^a\./, "");
    tiles = emptyLast(group?.values ?? [], (v) => v.count).flatMap((v): Tile[] => {
      const on = facets.active(group!.key, v.value, group!.type);
      const label = labels.facetValue(group!, v.value, v.label);
      searchIndex[`${group!.key}:${v.value}`] = foldWords([label]);
      return [
        {
          key: `${group!.key}:${v.value}`,
          choice: `${group!.key}:${v.value}`,
          href: facets.href(group!.key, v.value, group!.type),
          label,
          icon: null,
          photo: `/kinds/${directions.dir}/${attribute}/${v.value}.webp`,
          on,
          nofollow: true,
          count: v.count,
        },
      ];
    });
  } else {
    const keys = shown(open);
    const alone = kinds.length === 1 ? kinds[0] : null;
    tiles = keys.map((k) => {
      const node = byKey.get(k)!;
      searchIndex[k] = foldWords(kindWords(node));
      return {
        key: k,
        choice: kindChoice(k),
        // the kind shown alone goes back to its whole direction, or to the section when it is all there is
        href: alone === k ? (keys.length > 1 ? scope(keys) : section) : scope([k]),
        label: node.name,
        icon: node.icon,
        photo: photo(k),
        on: alone === k,
        count: counts[k] ?? 0,
      };
    });
  }
  return { cards, open: { key: open.key, label: labels.direction(open.key), tiles, searchIndex } };
}

/** Whether a list mixes ads of several kinds, so each card names its own (Motor's section page). */
export function listMixesKinds(ui: SectionUi, state: ListState, pairs: Pairs): boolean {
  return Boolean(ui.directions) && (!state.sector || Boolean(get(pairs, KINDS_PARAM)));
}
