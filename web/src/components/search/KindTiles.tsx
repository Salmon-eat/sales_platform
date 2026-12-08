import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { iconByName } from "@/lib/category-icons";
import { facetValueLabel } from "@/lib/facets";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import { sectionUi } from "@/lib/sections";
import type { CategoryNode, SearchResponse } from "@/lib/types";

type Props = { categories: CategoryNode[]; data: SearchResponse; pairs: Pairs; state: ListState; link: Linker };

type Tile = { key: string; href: string; label: string; icon: string | null; on: boolean; nofollow?: boolean };

/**
 * A row of icon tiles under a section's head: "all", each category of the section, then the section's
 * own filters (new builds, holiday lets). Which sections have it and which filters it adds is section
 * data (SECTION_UI.kindTiles); the categories and their icons come from the taxonomy.
 */
export async function KindTiles({ categories, data, pairs, state, link }: Props) {
  const { kindTiles: extras, tileKinds } = sectionUi(state.section.key);
  if (!extras) return null;
  const t = await getTranslations("search");
  const facets = makeFacetLinks(link, state, pairs);

  const filters: Tile[] = extras.flatMap(({ choice: [key, value], icon }) => {
    const group = data.facets.find((g) => g.key === key);
    const option = group?.values.find((v) => v.value === value);
    if (!group || !option) return [];
    const on = facets.active(key, value, group.type);
    return [{ key: `${key}:${value}`, href: facets.href(key, value, group.type), label: facetValueLabel(group, value, option.label, t), icon, on, nofollow: true }];
  });
  const shown = tileKinds
    ? tileKinds.flatMap((slug) => categories.filter((c) => (c.slugs.es ?? c.slug) === slug))
    : categories;
  const kinds: Tile[] = shown.map((c) => ({
    key: c.slugs.es ?? c.slug,
    href: link({ sector: { key: c.slugs.es ?? c.slug, slug: c.slug, name: c.name } }, pairs),
    label: c.name,
    icon: c.icon,
    on: state.sector?.slug === c.slug,
  }));
  const all: Tile = {
    key: "all",
    href: link({ sector: null }, pairs),
    label: t("allKinds"),
    icon: "layout-grid",
    on: !state.sector && !filters.some((f) => f.on),
  };

  return (
    <div className="container">
      <nav className="kind-tiles" aria-label={t("categoriesAds")}>
        {[all, ...kinds, ...filters].map((tile) => {
          const Icon = iconByName(tile.icon);
          return (
            <Link
              key={tile.key}
              href={tile.href}
              scroll={false}
              rel={tile.nofollow ? "nofollow" : undefined}
              className={tile.on ? "kind-tile kind-tile--on" : "kind-tile"}
              aria-current={tile.on ? "page" : undefined}
            >
              <Icon size={24} strokeWidth={1.8} aria-hidden />
              <span>{tile.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
