import { BriefcaseBusiness, Car, House, type LucideIcon, Scale, Wrench } from "lucide-react";

/**
 * Sections that open with a photo banner on their list pages. A section is added here with its icon and
 * its two photos (/banners/<key>-wide-<w>.webp for wide screens, /banners/<key>-phone-<w>.webp for
 * phones); the words live in messages under banners.<key>. Sections without an entry keep the plain head.
 */
export type SectionBanner = {
  icon: LucideIcon;
  /** the categories ticked on the banner, by their Spanish slug, in this order */
  kinds?: string[];
  /** or plain promises instead of categories: message keys banners.<key>.ticks.<tick> */
  ticks?: string[];
  /** the tall head of the drivers' page: a bigger photo and title, the search panel set into its lower edge */
  big?: boolean;
};

export const SECTION_BANNERS: Record<string, SectionBanner> = {
  // the fields of work are the tiles right under it, so the banner ticks nothing
  empleo: { icon: BriefcaseBusiness, big: true },
  "servicios-sec": { icon: Wrench, big: true },
  // a category page (lib/sections CATEGORY_PAGES): the advisers' catalogue
  asesoria: { icon: Scale, big: true },
  inmobiliaria: { icon: House, big: true, kinds: ["casas", "pisos", "chalets", "locales", "terrenos", "oficinas"] },
  // the kinds of vehicle are the tiles right under it, so the banner promises instead
  motor: { icon: Car, big: true, ticks: ["many", "safe", "price"] },
};

export const BANNER_WIDTHS = { wide: [1200, 2400], phone: [720, 1440] } as const;

/** The phone photo is used up to this width; above it, the wide one. Matches the phone layout in CSS. */
export const BANNER_PHONE_MAX = 640;
