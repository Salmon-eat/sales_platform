import { chosenKinds, kindChoice, kindPlaces, KINDS_PARAM, makeKindLinks } from "@/lib/kind-choice";
import { foldWords, type KindIndex, kindWords } from "@/lib/kind-search";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import type { FamilyKey, QuickKey } from "@/lib/message-keys";
import { offeredKinds, type SectionUi } from "@/lib/sections";
import { byFamily } from "@/lib/side-menu";
import { categoryKey, emptyLast } from "@/lib/taxonomy";
import type { CategoryNode, FacetGroup, SearchResponse } from "@/lib/types";

/** One tile of the row under a section's head: "all", a kind, or a filter (new builds). */
export type Tile = {
  key: string;
  /** the choice it switches, named as everywhere on the page (lib/navigation-pending: toggleMark); none for "all" */
  choice?: string;
  href: string;
  label: string;
  icon: string | null;
  photo?: string;
  on: boolean;
  /** a filter tile: its page is not one for search engines to follow */
  nofollow?: boolean;
  count?: number;
};

/** A kind in the families' catalogue below the row. */
export type CatalogueKind = {
  key: string;
  choice: string;
  href: string;
  name: string;
  icon: string | null;
  photo?: string;
  count: number;
  on: boolean;
  /** a kind inside a kind split further (single rooms under rooms): shown a step in */
  inside: boolean;
};

export type KindTilesModel = {
  tiles: Tile[];
  withPhotos: boolean;
  /** the tiles' rows, scrolling sideways together (SECTION_UI.tileRows) */
  rows: 1 | 2;
  /** every kind under its family, and how many kinds there are (a split kind's own link not counted) */
  catalogue: { total: number; groups: { key: string; title: string | null; kinds: CatalogueKind[] }[] } | null;
  /** the words of each tile and catalogue line, by key, for the quick filter ("all" is never filtered out) */
  searchIndex: KindIndex;
};

/** The words the model needs; the component reads them from the messages. */
export type KindTilesLabels = {
  all: string;
  /** a short card's words (SECTION_UI.quickTiles) */
  quick: (key: QuickKey) => string;
  /** a family's heading (SECTION_UI.menuGroups) */
  family: (key: FamilyKey) => string;
  /** a filter value as a person reads it */
  facetValue: (group: FacetGroup, value: string, label: string | null) => string;
};

export type KindTilesInput = {
  ui: SectionUi;
  /** the tiles: a section's categories, or the kinds inside a category on a category page */
  categories: CategoryNode[];
  level: "sector" | "profession";
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
  labels: KindTilesLabels;
};

type Kind = { node: CategoryNode; parent: CategoryNode | null };

/**
 * The row of tiles under a section's head and the families' catalogue below it, as data. The row is "all",
 * each category of the section, then the section's own filters (SECTION_UI.kindTiles); a section with the
 * client's short cards (SECTION_UI.quickTiles, real estate) shows only those, and every kind under its
 * family below. Null when the section has no row.
 */
export function buildKindTiles({ ui, categories, level, data, pairs, state, link, labels }: KindTilesInput): KindTilesModel | null {
  const { kindTiles: extras, tileKinds, notInRow, tileRows, tilePhotos, quickTiles, menuGroups: families } = ui;
  if (!extras) return null;
  const photo = (name: string) => (tilePhotos ? `/kinds/${tilePhotos.dir}/${name}.webp` : undefined);
  // the offers of each kind, by its key: every kind of the section, and those the filters show on top (a
  // key can name both a sector and a profession; the shown ones are the ones meant here)
  const counts = new Map([...Object.entries(data.category_counts ?? {}), ...data.categories.map((c) => [c.key, c.count] as const)]);
  // the drivers' page counts each speciality; a section's row of kinds counts only with the short cards
  const counted = level === "profession" || Boolean(quickTiles);
  const countOf = (key: string) => (counted ? (counts.get(key) ?? 0) : undefined);
  const facets = makeFacetLinks(link, state, pairs);

  const kindPhoto = (key: string) => (tilePhotos?.kinds.includes(key) ? photo(key) : undefined);
  // the ads behind each tile, whether the tile shows its count or not: the empty ones go last (emptyLast)
  const ads = new Map<string, number>();
  const emptyTilesLast = (tiles: Tile[]) => emptyLast(tiles, (t) => ads.get(t.key));
  const filterTile = (key: string, value: string, icon: string, label?: string, photoName?: string): Tile[] => {
    const group = data.facets.find((g) => g.key === key);
    const option = group?.values.find((v) => v.value === value);
    if (!group || !option) return [];
    ads.set(`${key}:${value}`, option.count);
    return [
      {
        key: `${key}:${value}`,
        choice: `${key}:${value}`,
        href: facets.href(key, value, group.type),
        label: label ?? labels.facetValue(group, value, option.label),
        icon,
        photo: photoName ? photo(photoName) : undefined,
        on: facets.active(key, value, group.type),
        nofollow: true,
        count: counted ? option.count : undefined,
      },
    ];
  };
  const filters = quickTiles ? [] : emptyTilesLast(extras.flatMap(({ choice: [key, value], icon }) => filterTile(key, value, icon)));

  // every kind a visitor can open: a kind, or a kind inside one on a section's page (single rooms)
  const named = (c: CategoryNode) => ({ key: categoryKey(c), slug: c.slug, name: c.name });
  const kindsByKey = new Map<string, Kind>(
    categories.flatMap((c) => [
      [categoryKey(c), { node: c, parent: null }] as const,
      ...(level === "sector" ? offeredKinds(c.children ?? []).map((k) => [categoryKey(k), { node: k, parent: c }] as const) : []),
    ]),
  );
  // several kinds can be chosen at once; a second click lets one go (lib/kind-choice)
  const places = kindPlaces(categories, level);
  const none = level === "sector" ? { sector: null } : { profession: null };
  // a speciality chosen under a kind of the row (not a tile of its own) narrows that kind, it is no tile choice
  const profession = state.profession && places.has(state.profession.key) ? state.profession.key : null;
  const chosen = chosenKinds(level === "sector" ? [state.sector?.key, profession] : [profession], pairs, places);
  const kindLinks = makeKindLinks({ link, pairs, chosen, places, none });
  const kindHref = ({ node }: Kind) => kindLinks.href(categoryKey(node));
  const kindOn = ({ node }: Kind) => kindLinks.on(categoryKey(node));
  const kindAds = (kind: Kind) => counts.get(categoryKey(kind.node)) ?? 0;
  const kindTile = (kind: Kind, label?: string, icon?: string, key = categoryKey(kind.node)): Tile => {
    ads.set(key, kindAds(kind));
    return {
      key,
      choice: kindChoice(categoryKey(kind.node)),
      href: kindHref(kind),
      label: label ?? kind.node.name,
      icon: icon ?? kind.node.icon,
      photo: kindPhoto(categoryKey(kind.node)),
      on: kindOn(kind),
      count: countOf(categoryKey(kind.node)),
    };
  };

  let kinds: Tile[];
  if (quickTiles) {
    kinds = quickTiles.flatMap((q) => {
      const label = labels.quick(q.key);
      if (q.type === "filter") return filterTile(q.choice[0], q.choice[1], q.icon, label, q.photo);
      const kind = kindsByKey.get(q.kind);
      return kind ? [kindTile(kind, label, q.icon, q.key)] : [];
    });
    kinds = emptyTilesLast(kinds);
  } else {
    // the section's chosen kinds lead in their order; every other kind follows, so none is missing
    const inRow = categories.filter((c) => !notInRow?.includes(categoryKey(c)));
    const first = (tileKinds ?? []).flatMap((slug) => inRow.filter((c) => categoryKey(c) === slug));
    kinds = emptyTilesLast([...first, ...inRow.filter((c) => !first.includes(c))].map((c) => kindTile({ node: c, parent: null })));
  }

  // "all" also lets go of a filter a tile chose (new builds), or it would lead back to the same page
  const tileChoices = [...extras.map((e) => e.choice), ...(quickTiles ?? []).flatMap((q) => (q.type === "filter" ? [q.choice] : []))];
  const allPairs = pairs.filter(([k, v]) => k !== KINDS_PARAM && !tileChoices.some(([ck, cv]) => ck === k && cv === v));
  const all: Tile = {
    key: "all",
    href: link(none, allPairs),
    label: labels.all,
    icon: "layout-grid",
    photo: tilePhotos?.all ? photo("todos") : undefined,
    on: !chosen.length && ![...kinds, ...filters].some((f) => f.on && f.nofollow),
  };

  // a page with families (the drivers' six groups, real estate's five) opens every kind under its family;
  // a kind split further stays a link of its own (all land, its older ads too), its kinds under it
  const leaves = (c: CategoryNode): (Kind & { split?: boolean })[] => {
    const inside = level === "sector" ? offeredKinds(c.children ?? []) : [];
    const own = { node: c, parent: null };
    return inside.length ? [{ ...own, split: true }, ...inside.map((k) => ({ node: k, parent: c }))] : [own];
  };
  const groups =
    families && ((tileKinds && level === "profession") || quickTiles)
      ? byFamily(new Map(categories.map((c) => [categoryKey(c), c])), families, labels.family).map((group) => ({
          key: group.key,
          title: group.title,
          // a kind split further moves with its own kinds, as one: it has ads while one of them has
          kinds: emptyLast(group.links.map(leaves), (unit) => Math.max(...unit.map(kindAds))).flat(),
        })).filter((group) => group.kinds.length > 0)
      : null;

  // Only what the page shows is searched (a kind kept out of the row is not), or a match nobody can see
  // would hide the "nothing found" offer. A kind answers for itself and the kinds inside it; a filter or a
  // short card for its words on the page too.
  const quickKind = new Map<string, string>((quickTiles ?? []).flatMap((q) => (q.type === "kind" ? [[q.key, q.kind] as const] : [])));
  const searchIndex: KindIndex = {};
  for (const tile of [...kinds, ...filters]) {
    const kind = kindsByKey.get(quickKind.get(tile.key) ?? tile.key);
    searchIndex[tile.key] = foldWords([tile.label, ...(kind ? kindWords(kind.node) : [])]);
  }
  for (const kind of (groups ?? []).flatMap((g) => g.kinds)) searchIndex[categoryKey(kind.node)] ??= foldWords(kindWords(kind.node));

  return {
    searchIndex,
    tiles: [all, ...kinds, ...filters],
    withPhotos: Boolean(tilePhotos),
    rows: tileRows ?? 1,
    catalogue: groups && {
      total: groups.reduce((n, g) => n + g.kinds.filter((k) => !k.split).length, 0),
      groups: groups.map((g) => ({
        key: g.key,
        title: g.title,
        kinds: g.kinds.map((kind) => ({
          key: categoryKey(kind.node),
          choice: kindChoice(categoryKey(kind.node)),
          href: kindHref(kind),
          name: kind.node.name,
          icon: kind.node.icon,
          photo: kindPhoto(categoryKey(kind.node)),
          count: counts.get(categoryKey(kind.node)) ?? 0,
          on: kindOn(kind),
          inside: Boolean(kind.parent),
        })),
      })),
    },
  };
}
