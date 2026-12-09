/** Links between list pages: tier 1 lives in the path, tiers 2–3 in the query (spec §5, §6). */
import type { Locale } from "@/i18n/routing";

import { prefixed } from "./routes";
import { href, isActive, type Pairs, toggleValue } from "./search-url";
import type { NamedSlug } from "./types";

export const FEATURE_SLUGS: Record<"housing", Record<Locale, string>> = {
  housing: { es: "con-alojamiento", en: "with-housing", pt: "com-alojamento", fr: "avec-logement", de: "mit-unterkunft", uk: "z-zhytlom", ru: "s-zhilyom" },
};

export type ListState = {
  section: NamedSlug;
  sector: NamedSlug | null;
  profession: NamedSlug | null;
  feature: "housing" | null;
  location: string | null;
};

/** The filters a list page carries in its path ("with housing"), as the API takes them. */
export function pathFilters(feature: ListState["feature"]): Pairs {
  return feature === "housing" ? [["housing", "1"]] : [];
}

export type ListPatch = Partial<Omit<ListState, "section">>;

export function listPath(locale: Locale, state: ListState): string {
  const segments = [
    state.section.slug,
    state.sector?.slug,
    state.profession?.slug,
    state.feature ? FEATURE_SLUGS[state.feature][locale] : null,
    state.location,
  ].filter(Boolean);
  return prefixed(locale, segments.join("/"));
}

/** Builds a link to the same page with some tier-1 parts changed and a new query. */
export function makeLinker(locale: Locale, state: ListState) {
  return (patch: ListPatch, pairs: Pairs = []): string => {
    const next: ListState = { ...state, ...patch };
    if (patch.sector === null) next.profession = null;
    return href(listPath(locale, next), pairs.filter(([k]) => k !== "page"));
  };
}

export type Linker = ReturnType<typeof makeLinker>;

/**
 * "Clear all filters": the same page with nothing chosen, the typed words included (the head search and
 * the filters are one search). A category page (the drivers) is its category, so only what is inside goes.
 */
export function clearAllHref(link: Linker, onCategoryPage: boolean): string {
  return link(onCategoryPage ? { profession: null, feature: null, location: null } : { sector: null, feature: null, location: null });
}

type Mode = "bool" | "multi" | "single" | "range";

/** Switching one filter value on or off from a list page, and whether it is on. "With housing" lives in
 * the path (spec §6), every other filter in the query. Shared by the filters panel and the quick buttons. */
export function makeFacetLinks(link: Linker, state: ListState, pairs: Pairs) {
  return {
    href(key: string, value: string, mode: Mode): string {
      if (key === "housing") return link({ feature: state.feature ? null : "housing" }, pairs);
      return link({}, toggleValue(pairs, key, value, mode));
    },
    active(key: string, value: string, mode: Mode): boolean {
      return key === "housing" ? state.feature === "housing" : isActive(pairs, key, value, mode);
    },
  };
}
