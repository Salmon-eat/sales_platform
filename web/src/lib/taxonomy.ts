import type { CategoryNode } from "./types";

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

/** Whether a list page offers a kind: it has ads now, or it is the one chosen. The owner's rule (master
 * spec 1.1): an empty kind is hidden from search, its tiles and pickers, but stays in the post form so the
 * first ad can be placed; it shows up again with that ad. */
export const offersKind = (count: number | undefined, chosen: boolean): boolean => (count ?? 0) > 0 || chosen;

/** A text characteristic (an OEM number, "Golf VII") is at most this long: the API's MAX_TEXT_VALUE. */
export const MAX_TEXT_VALUE = 80;
