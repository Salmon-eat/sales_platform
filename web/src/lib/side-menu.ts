import type { Locale } from "@/i18n/routing";
import { prefixed } from "@/lib/routes";
import { categoryPageKey, offeredKinds, sectionUi } from "@/lib/sections";
import { categoryKey } from "@/lib/taxonomy";
import type { Taxonomy } from "@/lib/types";

export type MenuLink = { href: string; label: string };
/** A family of categories in the side menu; a group without a title is a plain list. */
export type MenuGroup = { key: string; title: string | null; links: MenuLink[] };
/** One section of the side menu with the kinds it opens into (none for our own pages). */
export type MenuSection = { key: string; href: string; label: string; groups: MenuGroup[] };

type Section = Taxonomy["sections"][number];
type Category = Section["categories"][number];

/** Families of kinds by Spanish slug, in their order (SECTION_UI.menuGroups). */
export type Families = { key: string; kinds: string[] }[];

/**
 * Items under their families, in the families' order; items no family names follow at the end without a
 * title, so a kind added to the taxonomy is never lost. Without families: one plain list.
 */
export function byFamily<T>(
  items: Map<string, T>,
  families: Families | undefined,
  familyTitle: (key: string) => string,
): { key: string; title: string | null; links: T[] }[] {
  if (!families) return items.size ? [{ key: "all", title: null, links: [...items.values()] }] : [];
  const placed = new Set<string>();
  const groups = families.flatMap(({ key, kinds }) => {
    const found = kinds.flatMap((kind) => {
      const item = items.get(kind);
      if (!item) return [];
      placed.add(kind);
      return [item];
    });
    return found.length ? [{ key, title: familyTitle(key), links: found }] : [];
  });
  const rest = [...items].filter(([kind]) => !placed.has(kind)).map(([, item]) => item);
  return rest.length ? [...groups, { key: "rest", title: null, links: rest }] : groups;
}

/** The kinds a section opens into in the phone side menu, under its families when it has them (jobs). */
export function menuGroups(section: Section, locale: Locale, familyTitle: (key: string) => string): MenuGroup[] {
  const links = new Map(
    offeredKinds(section.categories).map((c) => [categoryKey(c), { href: prefixed(locale, `${section.slug}/${c.slug}`), label: c.name }]),
  );
  return byFamily(links, sectionUi(section.key).menuGroups, familyTitle);
}

/** A menu entry that is one category of a section (the advisers, the drivers): it opens into the kinds
 * inside that category, under the category page's families when it has them (the drivers' groups). */
export function categoryMenuGroups(section: Section, category: Category, locale: Locale, familyTitle: (key: string) => string): MenuGroup[] {
  const links = new Map(
    offeredKinds(category.children).map((c) => [
      categoryKey(c),
      { href: prefixed(locale, `${section.slug}/${category.slug}/${c.slug}`), label: c.name },
    ]),
  );
  const page = categoryPageKey(section.key, categoryKey(category));
  return byFamily(links, page ? sectionUi(page).menuGroups : undefined, familyTitle);
}
