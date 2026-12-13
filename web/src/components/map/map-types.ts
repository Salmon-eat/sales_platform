export type MapPoint = { lat: number; lon: number };

export type MapMarker = {
  id: string | number;
  at: MapPoint;
  label?: string;
  /** a line under the name in the pin's card: the salary, the price */
  detail?: string;
  href?: string;
  /** the words of the card's link to the ad; a pin with a link opens a card on a tap */
  open?: string;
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
  /** the words of a button that picks the map's centre: the same without a mouse or a finger */
  pickHere?: string;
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

/** Leaflet's own credit, without the flag it puts before it by default: a board for everyone in Spain
 * shows no country's flag on its maps */
export const MAP_PREFIX = '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>';

/** what the API takes as a point (PointIn): mainland Spain, the Balearic and the Canary Islands */
export const inSpain = (p: MapPoint) => p.lat >= 27 && p.lat <= 44 && p.lon >= -19 && p.lon <= 5;

/** Madrid, for a map with nothing better to centre on */
export const SPAIN_CENTRE: MapPoint = { lat: 40.4168, lon: -3.7038 };
