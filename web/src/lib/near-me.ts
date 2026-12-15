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

/** the radii "near me" searches within, as the API takes them (NearbyIn) */
export const NEAR_MIN_M = 100;
export const NEAR_MAX_M = 50_000; // must match NEAR_MAX_M in api/app/schemas/search.py

export const allowedRadius = (r: unknown): r is number => typeof r === "number" && r >= NEAR_MIN_M && r <= NEAR_MAX_M;
