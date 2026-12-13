/**
 * "Near me" is offered in the "where" menus, but runs in the results (components/search/NearMe). The
 * two meet here: the results listen while they are on the page, a menu asks. A page without the
 * results (the home page, the posting form) has no listener, and its menus do not offer it.
 */
const listeners = new Set<() => void>();
// whatever has to make room for the results when "near me" starts (the phone's filters sheet)
const watchers = new Set<() => void>();

export function listenForNearMe(start: () => void): () => void {
  listeners.add(start);
  return () => {
    listeners.delete(start);
  };
}

export const nearMeOffered = () => listeners.size > 0;

export function whenNearMeStarts(step: () => void): () => void {
  watchers.add(step);
  return () => {
    watchers.delete(step);
  };
}

export function askNearMe(): void {
  for (const step of watchers) step();
  for (const start of listeners) start();
}

/** the radii offered at a tap; any other the visitor types in km, within what the API takes (NearbyIn) */
export const NEAR_RADII_M = [300, 600, 1000, 2000, 5000] as const;
const NEAR_MIN_M = 100;
const NEAR_MAX_M = 50_000; // must match NEAR_MAX_M in api/app/schemas/search.py

export const allowedRadius = (r: unknown): r is number => typeof r === "number" && r >= NEAR_MIN_M && r <= NEAR_MAX_M;

/** "7.5" or "7,5" km as metres, to a tenth of a km (what the page shows is what is searched), held within
 * the radii the API takes; null for anything that is no distance */
export function typedRadius(text: string): number | null {
  const km = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(km) || km <= 0) return null;
  return Math.min(NEAR_MAX_M, Math.max(NEAR_MIN_M, Math.round(km * 10) * 100));
}

/** whether a radius is one of those offered at a tap, or one the visitor typed */
export const offeredRadius = (r: number) => (NEAR_RADII_M as readonly number[]).includes(r);
