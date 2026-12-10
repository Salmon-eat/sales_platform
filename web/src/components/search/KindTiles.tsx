import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { iconByName } from "@/lib/category-icons";
import { facetValueLabel } from "@/lib/facets";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import { isJobsSection, offeredKinds, sectionUi } from "@/lib/sections";
import { byFamily } from "@/lib/side-menu";
import { categoryKey } from "@/lib/taxonomy";
import type { CategoryNode, SearchResponse } from "@/lib/types";

import { ScrollRow } from "./ScrollRow";

type Props = {
  /** the SECTION_UI entry the row follows: the section's, or a category page's (lib/sections) */
  uiKey: string;
  /** the tiles: a section's categories, or the kinds inside a category on a category page */
  categories: CategoryNode[];
  level: "sector" | "profession";
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
};

type Tile = {
  key: string;
  href: string;
  label: string;
  icon: string | null;
  photo?: string;
  on: boolean;
  nofollow?: boolean;
  count?: number;
};

/**
 * A row of icon tiles under a section's head: "all", each category of the section, then the section's
 * own filters (new builds, holiday lets). The row scrolls sideways with arrows when it is too long. Which
 * sections have it and which filters it adds is section data (SECTION_UI.kindTiles); the categories and
 * their icons come from the taxonomy. A section with the client's short cards (SECTION_UI.quickTiles,
 * real estate) shows only those in the row, and every kind under its family below it.
 */
export async function KindTiles({ uiKey, categories, level, data, pairs, state, link }: Props) {
  const { kindTiles: extras, tileKinds, tilePhotos, quickTiles, menuGroups: families } = sectionUi(uiKey);
  const photo = (name: string) => (tilePhotos ? `/kinds/${tilePhotos.dir}/${name}.webp` : undefined);
  if (!extras) return null;
  const t = await getTranslations("search");
  const tPage = await getTranslations(`banners.${uiKey}` as "banners.conductores");
  // the offers of each kind, by its Spanish slug: every kind of the section, and those the filters show on
  // top (a Spanish slug can name both a sector and a profession; the shown ones are the ones meant here)
  const counts = new Map([...Object.entries(data.category_counts ?? {}), ...data.categories.map((c) => [c.key, c.count] as const)]);
  // the drivers' page counts each speciality; a section's row of kinds counts only with the short cards
  const counted = level === "profession" || Boolean(quickTiles);
  const countOf = (key: string) => (counted ? (counts.get(key) ?? 0) : undefined);
  const facets = makeFacetLinks(link, state, pairs);
  // vacancies on the jobs pages, ads everywhere else
  const countKey = isJobsSection(state.section.key) ? "found" : "foundAds";

  const filterTile = (key: string, value: string, icon: string, label?: string): Tile[] => {
    const group = data.facets.find((g) => g.key === key);
    const option = group?.values.find((v) => v.value === value);
    if (!group || !option) return [];
    const on = facets.active(key, value, group.type);
    const name = label ?? facetValueLabel(group, value, option.label, t);
    return [{ key: `${key}:${value}`, href: facets.href(key, value, group.type), label: name, icon, on, nofollow: true, count: counted ? option.count : undefined }];
  };
  const filters: Tile[] = quickTiles ? [] : extras.flatMap(({ choice: [key, value], icon }) => filterTile(key, value, icon));

  // every kind a visitor can open: a kind, or a kind inside one on a section's page (single rooms)
  const named = (c: CategoryNode) => ({ key: categoryKey(c), slug: c.slug, name: c.name });
  type Kind = { node: CategoryNode; parent: CategoryNode | null };
  const kindHref = ({ node, parent }: Kind) =>
    link(
      parent ? { sector: named(parent), profession: named(node) } : level === "sector" ? { sector: named(node), profession: null } : { profession: named(node) },
      pairs,
    );
  const kindOn = ({ node, parent }: Kind) =>
    (parent || level === "profession" ? state.profession : state.sector)?.key === categoryKey(node);
  const kindsByKey = new Map<string, Kind>(
    categories.flatMap((c) => [
      [categoryKey(c), { node: c, parent: null }] as const,
      ...(level === "sector" ? offeredKinds(c.children ?? []).map((k) => [categoryKey(k), { node: k, parent: c }] as const) : []),
    ]),
  );
  const kindTile = (kind: Kind, label?: string, icon?: string): Tile => ({
    key: categoryKey(kind.node),
    href: kindHref(kind),
    label: label ?? kind.node.name,
    icon: icon ?? kind.node.icon,
    photo: tilePhotos?.kinds.includes(categoryKey(kind.node)) ? photo(categoryKey(kind.node)) : undefined,
    on: kindOn(kind),
    count: countOf(categoryKey(kind.node)),
  });

  let kinds: Tile[];
  if (quickTiles) {
    kinds = quickTiles.flatMap((q) => {
      const label = tPage(`quick.${q.key}` as "all");
      if ("choice" in q) return filterTile(q.choice[0], q.choice[1], q.icon, label);
      const kind = kindsByKey.get(q.kind);
      return kind ? [{ ...kindTile(kind, label, q.icon), key: q.key }] : [];
    });
  } else {
    // the section's chosen kinds lead in their order; every other kind follows, so none is missing
    const first = (tileKinds ?? []).flatMap((slug) => categories.filter((c) => categoryKey(c) === slug));
    kinds = [...first, ...categories.filter((c) => !first.includes(c))].map((c) => kindTile({ node: c, parent: null }));
  }
  const chosen = level === "sector" ? state.sector : state.profession;
  // "all" also lets go of a filter a tile chose (new builds), or it would lead back to the same page
  const tileChoices = [...extras.map((e) => e.choice), ...(quickTiles ?? []).flatMap((q) => ("choice" in q ? [q.choice] : []))];
  const allPairs = pairs.filter(([k, v]) => !tileChoices.some(([ck, cv]) => ck === k && cv === v));
  const all: Tile = {
    key: "all",
    href: link(level === "sector" ? { sector: null } : { profession: null }, allPairs),
    label: t("allKinds"),
    icon: "layout-grid",
    photo: tilePhotos?.all ? photo("todos") : undefined,
    on: !chosen && ![...kinds, ...filters].some((f) => f.on && f.nofollow),
  };

  // a page with families (the drivers' six groups, real estate's five) opens every kind under its family
  // below the tiles; a kind split further opens into its own kinds there
  const tMenu = await getTranslations("menu");
  // a kind split further stays a link of its own (all land, its older ads too), its kinds under it
  const leaves = (c: CategoryNode): (Kind & { split?: boolean })[] => {
    const inside = level === "sector" ? offeredKinds(c.children ?? []) : [];
    const own = { node: c, parent: null };
    return inside.length ? [{ ...own, split: true }, ...inside.map((k) => ({ node: k, parent: c }))] : [own];
  };
  const groups =
    families && ((tileKinds && level === "profession") || quickTiles)
      ? byFamily(new Map(categories.map((c) => [categoryKey(c), c])), families, (key) => tMenu(`groups.${key}` as "groups.transport")).map(
          (group) => ({ ...group, kinds: group.links.flatMap(leaves) }),
        )
      : null;
  const catalogue = groups && (
    <details className="kind-catalogue">
      <summary>{tPage("all", { count: groups.reduce((n, g) => n + g.kinds.filter((k) => !k.split).length, 0) })}</summary>
      <div className="kind-catalogue__groups">
        {groups.map((group) => (
          <section key={group.key} className="kind-catalogue__group">
            {group.title && <h3>{group.title}</h3>}
            <ul>
              {group.kinds.map((kind) => {
                const Icon = iconByName(kind.node.icon);
                return (
                  <li key={kind.node.slug} className={kind.parent ? "kind-catalogue__inside" : undefined}>
                    <Link href={kindHref(kind)} className={kindOn(kind) ? "kind-catalogue__link kind-catalogue__link--on" : "kind-catalogue__link"}>
                      <Icon size={18} strokeWidth={1.8} aria-hidden />
                      <span>{kind.node.name}</span>
                      <small>{counts.get(categoryKey(kind.node)) ?? 0}</small>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );

  return (
    <div className="container">
      <ScrollRow className={tilePhotos ? "kind-tiles kind-tiles--photos" : "kind-tiles"} label={t("categoriesAds")}>
        {[all, ...kinds, ...filters].map((tile) => {
          const Icon = iconByName(tile.icon);
          return (
            <Link
              key={tile.key}
              href={tile.href}
              scroll={false}
              rel={tile.nofollow ? "nofollow" : undefined}
              className={["kind-tile", tile.photo && "kind-tile--photo", tile.on && "kind-tile--on"].filter(Boolean).join(" ")}
              aria-current={tile.on ? "page" : undefined}
            >
              {tile.photo && <img src={tile.photo} alt="" width={240} height={160} loading="lazy" className="kind-tile__photo" />}
              {/* on a photo the icon sits small before the name, as in the client's mock-up */}
              <Icon size={tile.photo ? 16 : 24} strokeWidth={1.8} aria-hidden />
              <span>{tile.label}</span>
              {tile.count !== undefined && <small className="kind-tile__count">{t(countKey, { count: tile.count })}</small>}
            </Link>
          );
        })}
      </ScrollRow>
      {catalogue}
    </div>
  );
}
