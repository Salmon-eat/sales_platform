import { type Locale, localePrefix } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import { pageOf } from "@/lib/sections";
import { categoryPath } from "@/lib/taxonomy";
import type { DirectionKey, RequestDirection, RequestField, Taxonomy } from "@/lib/types";

/** On a phone the block of specialists stands between the results, after this many of them (the client's
 * spec, §13): the first ads are seen first, the offer of help right after them. */
export const INLINE_AFTER = 6;

/** The direction whose block a page's right column carries (its page is the section, or a category page
 * of its own look: the drivers, the advisers); none while that direction takes no requests. */
export function directionOfPage(directions: RequestDirection[], page: string): RequestDirection | undefined {
  return directions.find((d) => d.page === page);
}

/** The direction's form; `need` opens it with the first field chosen (real estate: a viewing). */
export function specialistsHref(locale: Locale, key: DirectionKey, need?: string): string {
  const query = new URLSearchParams({ d: key });
  if (need) query.set("need", need);
  return `${localizedPath(locale, { type: "static", key: "specialists" })}?${query}`;
}

/** What the form sends as answers: each field of the direction read by its key, numbers as numbers, the
 * empty ones left out (the API refuses keys it does not know, so nothing else goes). */
export function answersOf(fields: RequestField[], read: (key: string) => string): Record<string, string | number> {
  const answers: Record<string, string | number> = {};
  for (const field of fields) {
    const value = read(field.key).trim();
    if (!value) continue;
    answers[field.key] = field.type === "number" ? Number(value) : value;
  }
  return answers;
}

/** The list a direction's form goes back to: its section's, or its category page's (the drivers); the
 * home page when the taxonomy does not know it. */
export function pageListPath(taxonomy: Taxonomy, locale: Locale, page: string): string {
  const { section, category } = pageOf(page);
  const path = category
    ? categoryPath(taxonomy, locale, category)
    : taxonomy.sections.find((s) => s.key === section)?.slugs[locale];
  return path ? `${localePrefix(locale)}/${path}` : localizedPath(locale, { type: "home" });
}
