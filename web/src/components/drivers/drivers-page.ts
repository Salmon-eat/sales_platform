import type { FilterChoice } from "@/lib/sections";

/**
 * What the drivers page shows, as data: the profession its offers belong to, the attribute that lists
 * the kinds of transport, and the filters it offers as tiles. Labels come from the taxonomy and the
 * search words, icons are lucide names (lib/category-icons.ts). A tile whose filter the jobs section
 * does not have is simply left out.
 */
export const DRIVERS_PAGE = {
  /** the profession (Spanish slug) whose offers the page lists */
  profession: "conductor-ce",
  /** the sector the profession belongs to: "other transport" in the specialities card */
  sector: "transporte",
  /** the attribute whose options are the kinds of transport */
  transport: { key: "a.trailer_type", icons: { lona: "container", frigorifico: "snowflake", portacoches: "car-front", cisterna: "droplets" } },
  /** the profession itself and its sector in the specialities card */
  professionIcon: "truck",
  sectorIcon: "package",
  tiles: [
    { choice: ["a.route_scope", "nacional"], icon: "route" },
    { choice: ["a.route_scope", "internacional"], icon: "globe" },
    { choice: ["no_experience", "1"], icon: "graduation-cap" },
    { choice: ["a.suitable_for", "couples"], icon: "users" },
    { choice: ["contract", "indefinido"], icon: "file-check" },
    { choice: ["contract", "fijo_discontinuo"], icon: "calendar-range" },
  ] satisfies { choice: FilterChoice; icon: string }[],
  /** offers in the "featured" row: paid ones come first in the search, then the newest */
  featured: 3,
} as const;
