import {
  Archive,
  BedDouble,
  Briefcase,
  Building,
  Building2,
  CarFront,
  HardHat,
  House,
  LandPlot,
  Layers,
  LayoutGrid,
  type LucideIcon,
  Store,
  Sun,
  TreePalm,
  Umbrella,
  Warehouse,
} from "lucide-react";

/**
 * Icons by the names the taxonomy and SECTION_UI give them (lucide names, "tree-palm"). Only the names in
 * use are listed, so the page does not carry every icon there is; a new one is added here with its data.
 */
const ICONS: Record<string, LucideIcon> = {
  archive: Archive,
  "bed-double": BedDouble,
  briefcase: Briefcase,
  building: Building,
  "building-2": Building2,
  "car-front": CarFront,
  "hard-hat": HardHat,
  house: House,
  "land-plot": LandPlot,
  layers: Layers,
  "layout-grid": LayoutGrid,
  store: Store,
  sun: Sun,
  "tree-palm": TreePalm,
  umbrella: Umbrella,
  warehouse: Warehouse,
};

/** The icon for a name; a name not listed yet gets a neutral grid rather than nothing. */
export const iconByName = (name: string | null | undefined): LucideIcon => (name && ICONS[name]) || LayoutGrid;
