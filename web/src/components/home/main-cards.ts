import { Briefcase, Car, House, type LucideIcon, Scale, Truck, Wrench } from "lucide-react";

import type { AppRoute } from "@/lib/routes";

/**
 * The cards of "Main categories" on the home page, in the client's order. A card leads either to a
 * section of the board (its address comes from the taxonomy, so it follows the slug in every language)
 * or to one of our own pages. Words live in messages under home.cards.<key>; the photo is
 * /home/<key>-<width>.webp.
 */
export type MainCard = {
  key: string;
  to: { section: string } | AppRoute;
  icon: LucideIcon;
  /** the colour of the icon and the corner, alternating like a chequerboard */
  tone: "orange" | "navy";
};

export const MAIN_CARDS: MainCard[] = [
  // the drivers card always comes first: the agency's main business (owner, 2026-12-03)
  { key: "choferes", to: { type: "agency", key: "drivers" }, icon: Truck, tone: "orange" },
  { key: "empleo", to: { section: "empleo" }, icon: Briefcase, tone: "navy" },
  { key: "inmobiliaria", to: { section: "inmobiliaria" }, icon: House, tone: "orange" },
  { key: "motor", to: { section: "motor" }, icon: Car, tone: "navy" },
  { key: "legal", to: { type: "list", key: "documents" }, icon: Scale, tone: "orange" },
  { key: "servicios", to: { section: "servicios-sec" }, icon: Wrench, tone: "navy" },
];

/** The photo widths on disk; the browser picks one by the card's width and the screen's density. */
export const PHOTO_WIDTHS = [560, 960] as const;
