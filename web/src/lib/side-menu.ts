import type { Locale } from "@/i18n/routing";
import { prefixed } from "@/lib/routes";
import { sectionUi } from "@/lib/sections";
import type { Taxonomy } from "@/lib/types";

export type MenuLink = { href: string; label: string };
/** A family of categories in the side menu; a group without a title is a plain list. */
export type MenuGroup = { key: string; title: string | null; links: MenuLink[] };
/** One section of the side menu with the kinds it opens into (none for our own pages). */
export type MenuSection = { key: string; href: string; label: string; groups: MenuGroup[] };

type Section = Taxonomy["sections"][number];
type Category = Section["categories"][number];

/**
 * The kinds a section opens into in the phone side menu. A section with families (SECTION_UI.menuGroups,
 * jobs) lists its categories under them; categories no family names follow at the end, so a category
 * added to the taxonomy is never lost from the menu. Any other section is one plain list.
 */
export function menuGroups(section: Section, locale: Locale, familyTitle: (key: string) => string): MenuGroup[] {
  const links = new Map(
    section.categories.map((c) => [c.slugs.es ?? c.slug, { href: prefixed(locale, `${section.slug}/${c.slug}`), label: c.name }]),
  );
  const families = sectionUi(section.key).menuGroups;
  if (!families) return links.size ? [{ key: "all", title: null, links: [...links.values()] }] : [];

  const placed = new Set<string>();
  const groups = families.flatMap(({ key, kinds }) => {
    const found = kinds.flatMap((kind) => {
      const link = links.get(kind);
      if (!link) return [];
      placed.add(kind);
      return [link];
    });
    return found.length ? [{ key, title: familyTitle(key), links: found }] : [];
  });
  const rest = [...links].filter(([kind]) => !placed.has(kind)).map(([, link]) => link);
  return rest.length ? [...groups, { key: "rest", title: null, links: rest }] : groups;
}

/** A menu entry that is one category of a section (the catalogue of advisers): it opens into the kinds
 * inside that category. */
export function categoryMenuGroups(section: Section, category: Category, locale: Locale): MenuGroup[] {
  const links = category.children.map((c) => ({ href: prefixed(locale, `${section.slug}/${category.slug}/${c.slug}`), label: c.name }));
  return links.length ? [{ key: "all", title: null, links }] : [];
}
