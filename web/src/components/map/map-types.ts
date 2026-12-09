export type MapPoint = { lat: number; lon: number };

export type MapMarker = {
  id: string | number;
  at: MapPoint;
  label?: string;
  href?: string;
  active?: boolean;
};

export type MapProps = {
  center: MapPoint;
  zoom?: number;
  markers?: MapMarker[];
  /** the search area: the map fits it */
  circle?: { at: MapPoint; radiusM: number };
  /** a tap on the map (placing a pin) */
  onPick?: (point: MapPoint) => void;
  /** what a screen reader calls the map */
  label: string;
  className?: string;
};

// OpenStreetMap's own tiles need no key but have a fair-use policy (no bulk or offline downloads):
// fine while the site is small; another provider is one setting away
export const MAP_TILES = process.env.NEXT_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const MAP_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** Madrid, for a map with nothing better to centre on */
export const SPAIN_CENTRE: MapPoint = { lat: 40.4168, lon: -3.7038 };
