/**
 * Whether a page is on its way, for the loading bar, the dimmed results and the slow-connection notice.
 *
 * The App Router has no global "navigation started" event, so the start is seen where it happens (a
 * click on a same-site link, a router.push through usePendingRouter, Back/Forward) and the end when the
 * new URL commits. One store for the whole site: the bar and the results list read the same state.
 */

/** "list": the visitor changed a filter, the sort or the page of the list in view; "page": anything else */
export type NavScope = "list" | "page";

export type NavState = {
  pending: boolean;
  scope: NavScope;
  /** grows with every start, so a timer of an old navigation never ends a newer one */
  id: number;
};

/** a list page marks its controls' area with this; its cards' area with data-list-items */
export const LIST_PAGE_ATTR = "data-list-page";
export const LIST_ITEMS_ATTR = "data-list-items";
/** spread onto those elements: <div {...LIST_PAGE_MARK}> */
export const LIST_PAGE_MARK = { [LIST_PAGE_ATTR]: "" } as const;
export const LIST_ITEMS_MARK = { [LIST_ITEMS_ATTR]: "" } as const;

/**
 * A link that switches one choice on or off (a filter, a kind's tile), named the same on every page: a
 * click on it while a page is still coming waits, then clicks it again on the page that came, so two quick
 * clicks both count (each link is built from the page it sits on and knows nothing of the other click).
 */
export const TOGGLE_ATTR = "data-toggle";
export const toggleMark = (key: string) => ({ [TOGGLE_ATTR]: key });

/** A choice clicked while a page is coming waits for it only when that page is the same list, refined: on
 * another page (another section, an ad) the same-named filter means something else, and replaying it there
 * would change results the visitor never asked to change. Anything else navigates as usual. */
export function waitsForPage(toggle: string | null, nav: NavState): toggle is string {
  return toggle !== null && nav.pending && nav.scope === "list";
}

/** A waiting choice looks switched when it was clicked an odd number of times: clicks are kept in order and
 * all replayed, since cutting a pair out is wrong for a choice that replaces another (a town, a sort). */
export function looksSwitched(waiting: string[], key: string): boolean {
  return waiting.filter((k) => k === key).length % 2 === 1;
}

type Click = { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean };
type Anchor = { href: string; target: string; hasDownload: boolean };

/** the address a visitor sees as "the same page": a jump to #section or the same link again loads nothing */
const pageOf = (url: URL) => url.origin + url.pathname + url.search;

/** Does going to `href` load another page of this site (not the same one, not another site or app)? */
export function leadsElsewhere(href: string, here: string): boolean {
  let to: URL;
  let from: URL;
  try {
    to = new URL(href, here);
    from = new URL(here);
  } catch {
    return false;
  }
  if (to.protocol !== "http:" && to.protocol !== "https:") return false; // mailto:, tel:, whatsapp:
  return to.origin === from.origin && pageOf(to) !== pageOf(from);
}

/** Does this click make the browser load another page of this site, here in this tab? */
export function startsNavigation(click: Click, anchor: Anchor, here: string): boolean {
  if (click.button !== 0 || click.ctrlKey || click.metaKey || click.shiftKey || click.altKey) return false;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasDownload || !anchor.href) return false;
  return leadsElsewhere(anchor.href, here);
}

/** A link inside a list page that is not one of its cards changes the list (filter, sort, page). */
export function scopeOf(anchor: Element): NavScope {
  return anchor.closest(`[${LIST_PAGE_ATTR}]`) && !anchor.closest(`[${LIST_ITEMS_ATTR}]`) ? "list" : "page";
}

// ------------------------------------------------------------------------------------------- the store

let state: NavState = { pending: false, scope: "page", id: 0 };
const listeners = new Set<() => void>();

function set(next: NavState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const navStore = {
  get: (): NavState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  start(scope: NavScope) {
    set({ pending: true, scope, id: state.id + 1 });
  },
  /** the new URL is in; with an id, only if no newer navigation started since */
  finish(id?: number) {
    if (!state.pending || (id !== undefined && id !== state.id)) return;
    set({ ...state, pending: false });
  },
};

/** the server-side snapshot: nothing is ever loading while the page is being rendered */
export const IDLE: NavState = { pending: false, scope: "page", id: 0 };
