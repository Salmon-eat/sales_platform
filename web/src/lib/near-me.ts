/**
 * "Near me" is offered in the "where" menus, but runs in the results (components/search/NearMe). The
 * two meet here: the results listen while they are on the page, a menu asks. A page without the
 * results (the home page, the posting form) has no listener, and its menus do not offer it.
 */
const listeners = new Set<() => void>();

export function listenForNearMe(start: () => void): () => void {
  listeners.add(start);
  return () => {
    listeners.delete(start);
  };
}

export const nearMeOffered = () => listeners.size > 0;

export function askNearMe(): void {
  for (const start of listeners) start();
}
