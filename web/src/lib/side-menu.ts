import type { Locale } from "@/i18n/routing";
import { prefixed } from "@/lib/routes";
import type { FamilyKey } from "@/lib/message-keys";
import { categoryPageKey, type Families, offeredKinds, sectionUi } from "@/lib/sections";
import { categoryKey } from "@/lib/taxonomy";
import type { Taxonomy } from "@/lib/types";

export type MenuLink = { href: string; label: string; icon: string | null };
/** A family of categories in the side menu, under its icon; a group without a title is a plain list. */
export type MenuGroup = { key: string; title: string | null; icon: string | null; links: MenuLink[] };
/** One section of the side menu with the kinds it opens into (none for our own pages). */
export type MenuSection = { key: string; href: string; label: string; groups: MenuGroup[] };

type Section = Taxonomy["sections"][number];
type Category = Section["categories"][number];

/**
 * Items under their families, in the families' order; items no family names follow at the end without a
 * title, so a kind added to the taxonomy is never lost. Without families: one plain list. A family's own
 * icon comes along (null when it names none).
 */
export function byFamily<T>(
  items: Map<string, T>,
  families: Families | undefined,
  familyTitle: (key: FamilyKey) => string,
): { key: string; title: string | null; icon: string | null; links: T[] }[] {
  if (!families) return items.size ? [{ key: "all", title: null, icon: null, links: [...items.values()] }] : [];
  const placed = new Set<string>();
  const groups = families.flatMap(({ key, kinds, icon }) => {
    const found = kinds.flatMap((kind) => {
      const item = items.get(kind);
      if (!item) return [];
      placed.add(kind);
      return [item];
    });
    return found.length ? [{ key, title: familyTitle(key), icon: icon ?? null, links: found }] : [];
  });
  const rest = [...items].filter(([kind]) => !placed.has(kind)).map(([, item]) => item);
  return rest.length ? [...groups, { key: "rest", title: null, icon: null, links: rest }] : groups;
}

/** A family without an icon of its own shows its first kind's, so every row of the menu has one. */
const withIcons = (groups: MenuGroup[]): MenuGroup[] => groups.map((g) => ({ ...g, icon: g.icon ?? g.links[0]?.icon ?? null }));

/** The kinds a section opens into in the phone side menu, under its families when it has them (jobs). */
export function menuGroups(section: Section, locale: Locale, familyTitle: (key: FamilyKey) => string): MenuGroup[] {
  const links = new Map(
    offeredKinds(section.categories).map((c) => [
      categoryKey(c),
      { href: prefixed(locale, `${section.slug}/${c.slug}`), label: c.name, icon: c.icon },
    ]),
  );
  return withIcons(byFamily(links, sectionUi(section.key).menuGroups, familyTitle));
}

/** A menu entry that is one category of a section (the advisers, the drivers): it opens into the kinds
 * inside that category, under the category page's families when it has them (the drivers' groups). */
export function categoryMenuGroups(section: Section, category: Category, locale: Locale, familyTitle: (key: FamilyKey) => string): MenuGroup[] {
  const links = new Map(
    offeredKinds(category.children).map((c) => [
      categoryKey(c),
      { href: prefixed(locale, `${section.slug}/${category.slug}/${c.slug}`), label: c.name, icon: c.icon },
    ]),
  );
  const page = categoryPageKey(section.key, categoryKey(category));
  return withIcons(byFamily(links, page ? sectionUi(page).menuGroups : undefined, familyTitle));
}

/** The one section of the menu the page belongs to: the deepest address that holds it. The advisers live
 * under the services' address, and both used to light up on an adviser's page. */
export function currentSection<T extends { key: string; href: string }>(sections: T[], pathname: string): T | null {
  const holds = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return sections.filter((s) => holds(s.href)).sort((a, b) => b.href.length - a.href.length)[0] ?? null;
}
