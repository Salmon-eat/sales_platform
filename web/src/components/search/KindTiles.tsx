import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { iconByName } from "@/lib/category-icons";
import { facetValueLabel } from "@/lib/facets";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import { sectionUi } from "@/lib/sections";
import { byFamily } from "@/lib/side-menu";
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
 * own filters (new builds, holiday lets). The row scrolls sideways with arrows when it is too long. Which sections have it and which filters it adds is section
 * data (SECTION_UI.kindTiles); the categories and their icons come from the taxonomy.
 */
export async function KindTiles({ uiKey, categories, level, data, pairs, state, link }: Props) {
  const { kindTiles: extras, tileKinds, tilePhotos, menuGroups: families } = sectionUi(uiKey);
  const photo = (name: string) => (tilePhotos ? `/kinds/${tilePhotos.dir}/${name}.webp` : undefined);
  if (!extras) return null;
  const t = await getTranslations("search");
  // a category page counts the offers of each kind it shows (the drivers' specialities)
  const counts = new Map(data.categories.map((c) => [c.slug, c.count]));
  const countOf = (slug: string) => (level === "profession" ? (counts.get(slug) ?? 0) : undefined);
  const facets = makeFacetLinks(link, state, pairs);

  const filters: Tile[] = extras.flatMap(({ choice: [key, value], icon }) => {
    const group = data.facets.find((g) => g.key === key);
    const option = group?.values.find((v) => v.value === value);
    if (!group || !option) return [];
    const on = facets.active(key, value, group.type);
    return [{ key: `${key}:${value}`, href: facets.href(key, value, group.type), label: facetValueLabel(group, value, option.label, t), icon, on, nofollow: true }];
  });
  // the section's chosen kinds lead in their order; every other kind follows, so none is missing
  const esSlug = (c: CategoryNode) => c.slugs.es ?? c.slug;
  const first = (tileKinds ?? []).flatMap((slug) => categories.filter((c) => esSlug(c) === slug));
  const shown = [...first, ...categories.filter((c) => !first.includes(c))];
  const chosen = level === "sector" ? state.sector : state.profession;
  const kinds: Tile[] = shown.map((c) => {
    const named = { key: c.slugs.es ?? c.slug, slug: c.slug, name: c.name };
    return {
      key: named.key,
      href: link(level === "sector" ? { sector: named } : { profession: named }, pairs),
      label: c.name,
      icon: c.icon,
      photo: tilePhotos?.kinds.includes(named.key) ? photo(named.key) : undefined,
      on: chosen?.slug === c.slug,
      count: countOf(c.slug),
    };
  });
  const all: Tile = {
    key: "all",
    href: link(level === "sector" ? { sector: null } : { profession: null }, pairs),
    label: t("allKinds"),
    icon: "layout-grid",
    photo: tilePhotos?.all ? photo("todos") : undefined,
    on: !chosen && !filters.some((f) => f.on),
  };

  // a page with families (the drivers' six groups) opens every kind under its family below the tiles
  const tMenu = await getTranslations("menu");
  const tPage = await getTranslations(`banners.${uiKey}` as "banners.conductores");
  const catalogue = tileKinds && families && level === "profession" && (
    <details className="kind-catalogue">
      <summary>{tPage("all", { count: categories.length })}</summary>
      <div className="kind-catalogue__groups">
        {byFamily(
          new Map(categories.map((c) => [c.slugs.es ?? c.slug, c])),
          families,
          (key) => tMenu(`groups.${key}` as "groups.transport"),
        ).map((group) => (
          <section key={group.key} className="kind-catalogue__group">
            {group.title && <h3>{group.title}</h3>}
            <ul>
              {group.links.map((c) => {
                const Icon = iconByName(c.icon);
                return (
                  <li key={c.slug}>
                    <Link
                      href={link({ profession: { key: c.slugs.es ?? c.slug, slug: c.slug, name: c.name } }, pairs)}
                      className={chosen?.slug === c.slug ? "kind-catalogue__link kind-catalogue__link--on" : "kind-catalogue__link"}
                    >
                      <Icon size={18} strokeWidth={1.8} aria-hidden />
                      <span>{c.name}</span>
                      <small>{counts.get(c.slug) ?? 0}</small>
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
              {tile.count !== undefined && <small className="kind-tile__count">{t("found", { count: tile.count })}</small>}
            </Link>
          );
        })}
      </ScrollRow>
      {catalogue}
    </div>
  );
}
