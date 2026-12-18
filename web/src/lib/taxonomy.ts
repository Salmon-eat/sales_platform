import type { Locale } from "@/i18n/routing";

import type { CategoryNode, Taxonomy } from "./types";

/** A category's stable key: its Spanish slug, the same in every language (config, messages and the API
 * name categories by it). The localized `slug` is only for addresses. An older API may lack `slugs`. */
export const categoryKey = (category: { slug: string; slugs?: Partial<Record<string, string>> }): string =>
  category.slugs?.es ?? category.slug;

/** The section's fields an ad of this kind carries: all of them, unless the kind names the ones it takes
 * (spare parts have no mileage). The API applies the same rule (Category.takes). */
export function sectionFieldsOf<T extends { key: string }>(fields: T[], kind: Pick<CategoryNode, "section_fields"> | null | undefined): T[] {
  const taken = kind?.section_fields;
  return taken ? fields.filter((f) => taken.includes(f.key)) : fields;
}

/** The owner's rule (2026-12-17, in place of hiding them): a kind without ads is still offered in the
 * tiles and pickers, after those with ads; each part keeps its own order. */
export function emptyLast<T>(items: T[], ads: (item: T) => number | undefined): T[] {
  const has = (item: T) => (ads(item) ?? 0) > 0;
  return [...items.filter(has), ...items.filter((item) => !has(item))];
}

/** A text characteristic (an OEM number, "Golf VII") is at most this long: the API's MAX_TEXT_VALUE. */
export const MAX_TEXT_VALUE = 80;

/** Canonical list path of a category ("robota/transport/vodii-ce"), without the language prefix. */
export function categoryPath(taxonomy: Taxonomy, locale: Locale, esSlug: string): string | null {
  const walk = (nodes: CategoryNode[], trail: string[]): string[] | null => {
    for (const node of nodes) {
      const here = [...trail, node.slugs[locale]];
      if (categoryKey(node) === esSlug) return here;
      const found = walk(node.children, here);
      if (found) return found;
    }
    return null;
  };
  for (const section of taxonomy.sections) {
    const found = walk(section.categories, [section.slugs[locale]]);
    if (found) return found.join("/");
  }
  return null;
}
