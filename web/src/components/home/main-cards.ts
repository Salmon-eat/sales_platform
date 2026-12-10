import { Briefcase, Car, House, type LucideIcon, Scale, Truck, Wrench } from "lucide-react";

import type { Locale } from "@/i18n/routing";
import { type AppRoute, localizedPath, prefixed } from "@/lib/routes";
import { DRIVERS_CATEGORY, JOBS_SECTION } from "@/lib/sections";
import { categoryKey } from "@/lib/taxonomy";

/**
 * The cards of "Main categories" on the home page, in the client's order. A card leads to a section
 * of the board, to one category of it (by its Spanish slug) or to one of our own pages; addresses on the
 * board come from the taxonomy, so they follow the slugs in every language. Words live in messages under home.cards.<key> (its "tab" is the short name
 * in the header, which lists the same cards); the photo is /home/<key>-<width>.webp.
 */
export type MainCard = {
  key: string;
  to: { section: string; category?: string } | AppRoute;
  icon: LucideIcon;
  /** the colour of the icon and the corner, alternating like a chequerboard */
  tone: "orange" | "navy";
};

export const MAIN_CARDS: MainCard[] = [
  // the drivers card always comes first: the agency's main business (owner, 2026-12-03)
  { key: "choferes", to: { section: JOBS_SECTION, category: DRIVERS_CATEGORY }, icon: Truck, tone: "orange" },
  { key: "empleo", to: { section: "empleo" }, icon: Briefcase, tone: "navy" },
  { key: "inmobiliaria", to: { section: "inmobiliaria" }, icon: House, tone: "orange" },
  { key: "motor", to: { section: "motor" }, icon: Car, tone: "navy" },
  // a catalogue of advisers and gestorías, as in the client's mock-up (owner chose it on 2026-12-08)
  { key: "legal", to: { section: "servicios-sec", category: "juridico" }, icon: Scale, tone: "orange" },
  { key: "servicios", to: { section: "servicios-sec" }, icon: Wrench, tone: "navy" },
];

type SectionRef = { key: string; slug: string; categories: { slug: string; slugs: Partial<Record<string, string>> }[] };

/** Where a card leads, and the key of its panel: a section's own, or the card's for a category and for
 * our pages. A card of a section or category the board no longer has leads nowhere (null). */
export function cardTarget(card: MainCard, locale: Locale, sections: SectionRef[]): { href: string; panelKey: string } | null {
  if ("section" in card.to) {
    const { section: key, category } = card.to;
    const section = sections.find((s) => s.key === key);
    if (!section) return null;
    if (!category) return { href: prefixed(locale, section.slug), panelKey: section.key };
    const found = section.categories.find((c) => categoryKey(c) === category);
    return found ? { href: prefixed(locale, `${section.slug}/${found.slug}`), panelKey: card.key } : null;
  }
  return { href: localizedPath(locale, card.to), panelKey: card.key };
}

/** The photo widths on disk; the browser picks one by the card's width and the screen's density. */
export const PHOTO_WIDTHS = [560, 960] as const;
