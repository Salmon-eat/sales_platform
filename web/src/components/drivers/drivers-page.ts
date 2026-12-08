/**
 * What the drivers page shows, as data: the profession its offers belong to, the attribute that lists
 * the kinds of transport (the tiles under the search). Labels come from the taxonomy, icons are lucide
 * names (lib/category-icons.ts).
 */
export const DRIVERS_PAGE = {
  /** the profession (Spanish slug) whose offers the page lists */
  profession: "conductor-ce",
  /** the sector the profession belongs to: "other transport", the last tile */
  sector: "transporte",
  /** the attribute whose options are the kinds of transport */
  transport: { key: "a.trailer_type", icons: { lona: "container", frigorifico: "snowflake", portacoches: "car-front", cisterna: "droplets" } },
  /** the profession itself and its sector in the tiles */
  professionIcon: "truck",
  sectorIcon: "package",
  /** offers in the "featured" row: paid ones come first in the search, then the newest */
  featured: 3,
} as const;
