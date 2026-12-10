"use client";

/**
 * Saved listings and sent applications, kept in this browser until sign-in exists (stage 6).
 * After sign-in they move into the account (spec §10: "move favourites from localStorage to the account").
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";

const PREFIX = "bazarcito:";
const FAVORITES = `${PREFIX}favorites`;
const APPLIED = `${PREFIX}applied`;
const COMPARE = `${PREFIX}compare`;
/** a table wider than four is not read on a phone; the API takes no more either */
export const COMPARE_LIMIT = 4;
const EVENT = "bazarcito:saved";
const LIMIT = 100; // same as GET /v1/listings/cards

export type AppliedEntry = { id: number; at: string };

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]"; // storage blocked (private mode, disabled site data)
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: the change lives until reload */
  }
  window.dispatchEvent(new Event(EVENT));
}

function parse<T>(raw: string, fallback: T): T {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

function subscribe(onChange: () => void) {
  // another tab changed any of the site's keys: every list here re-reads, a new list needs no edit here
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(PREFIX)) onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

// the server has no storage: render "nothing saved" first, then the real state after hydration
const serverSnapshot = () => "[]";

export function useFavorites() {
  const raw = useSyncExternalStore(subscribe, () => read(FAVORITES), serverSnapshot);
  const ids = useMemo(() => parse<number[]>(raw, []).filter(Number.isInteger), [raw]);
  const toggle = useCallback((id: number) => {
    const current = parse<number[]>(read(FAVORITES), []);
    write(FAVORITES, current.includes(id) ? current.filter((x) => x !== id) : [id, ...current].slice(0, LIMIT));
  }, []);
  return { ids, has: (id: number) => ids.includes(id), toggle };
}

/** One ad picked to compare and its category: only ads of one category are compared (cars with cars). */
type ComparePick = { id: number; kind: string };

/** Picks as stored. A list saved before the category was kept holds picks of unknown kinds, which could
 * mix a car with a motorbike: such a list starts afresh. */
function comparePicks(raw: string): ComparePick[] {
  const stored = parse<unknown[]>(raw, []);
  const known = (p: unknown): p is ComparePick =>
    typeof p === "object" && p !== null && Number.isInteger((p as ComparePick).id) && typeof (p as ComparePick).kind === "string" && (p as ComparePick).kind !== "";
  return stored.every(known) ? stored : [];
}

/** Why an ad was not added: four are picked already, or the picked ones are of another category. */
export type CompareRefusal = "full" | "otherKind" | null;

/** Ads picked to compare side by side (cars), in the order they were picked. */
export function useCompare() {
  const raw = useSyncExternalStore(subscribe, () => read(COMPARE), serverSnapshot);
  const ids = useMemo(() => comparePicks(raw).map((p) => p.id), [raw]);
  /** puts the ad in, or takes it out when it is there already; `kind` is its category */
  const toggle = useCallback((id: number, kind = ""): CompareRefusal => {
    const current = comparePicks(read(COMPARE));
    if (current.some((p) => p.id === id)) {
      write(COMPARE, current.filter((p) => p.id !== id));
      return null;
    }
    if (current.length >= COMPARE_LIMIT) return "full";
    if (current.some((p) => p.kind !== kind)) return "otherKind";
    write(COMPARE, [...current, { id, kind }]);
    return null;
  }, []);
  const clear = useCallback(() => write(COMPARE, []), []);
  return { ids, has: (id: number) => ids.includes(id), toggle, clear };
}

export function useApplied() {
  const raw = useSyncExternalStore(subscribe, () => read(APPLIED), serverSnapshot);
  const entries = useMemo(() => parse<AppliedEntry[]>(raw, []).filter((e) => Number.isInteger(e?.id)), [raw]);
  return { entries, get: (id: number) => entries.find((e) => e.id === id) };
}

export function markApplied(id: number) {
  const current = parse<AppliedEntry[]>(read(APPLIED), []).filter((e) => e.id !== id);
  write(APPLIED, [{ id, at: new Date().toISOString() }, ...current].slice(0, LIMIT));
}

export function forgetApplied(id: number) {
  write(APPLIED, parse<AppliedEntry[]>(read(APPLIED), []).filter((e) => e.id !== id));
}

/** Ads opened in this browser, the latest first: their cards look "visited", like links in Google results,
 * and the home page shows them back as the visitor's history. */
const VIEWED = `${PREFIX}viewed`;
const VIEWED_LIMIT = 500;

export function useViewed() {
  const raw = useSyncExternalStore(subscribe, () => read(VIEWED), serverSnapshot);
  const ids = useMemo(() => new Set(parse<number[]>(raw, []).filter(Number.isInteger)), [raw]);
  return { has: (id: number) => ids.has(id) };
}

/** The opened ads in order, the latest first. */
export function useViewedIds(): number[] {
  const raw = useSyncExternalStore(subscribe, () => read(VIEWED), serverSnapshot);
  return useMemo(() => parse<number[]>(raw, []).filter(Number.isInteger), [raw]);
}

export function clearViewed() {
  write(VIEWED, []);
}

export function markViewed(id: number) {
  const current = parse<number[]>(read(VIEWED), []);
  if (current[0] === id) return;
  write(VIEWED, [id, ...current.filter((x) => x !== id)].slice(0, VIEWED_LIMIT));
}

/** What this visitor searched for, the latest first, with the page it led to (section, town and
 * filters included), so a click in an empty search box brings the same results back. */
const SEARCHES = `${PREFIX}searches`;
const SEARCHES_LIMIT = 8;

export type RecentSearch = { q: string; href: string };

const sameWords = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function useRecentSearches(): RecentSearch[] {
  const raw = useSyncExternalStore(subscribe, () => read(SEARCHES), serverSnapshot);
  return useMemo(
    () => parse<RecentSearch[]>(raw, []).filter((s) => typeof s?.q === "string" && typeof s?.href === "string"),
    [raw],
  );
}

export function rememberSearch(q: string, href: string) {
  const words = q.trim();
  if (!words) return;
  const current = parse<RecentSearch[]>(read(SEARCHES), []);
  if (current[0] && sameWords(current[0].q, words) && current[0].href === href) return;
  // the same words searched again move to the top with their newest page
  const rest = current.filter((s) => !sameWords(s.q, words));
  write(SEARCHES, [{ q: words, href }, ...rest].slice(0, SEARCHES_LIMIT));
}

export function forgetSearch(q: string) {
  write(SEARCHES, parse<RecentSearch[]>(read(SEARCHES), []).filter((s) => !sameWords(s.q, q)));
}

export function clearSearches() {
  write(SEARCHES, []);
}

/** The candidate's name and phone from the last application: the next one is sent in one click.
 * Kept only in this browser; "not me" forgets them (shared phone or computer). */
export type SavedContact = {
  name: string;
  phone: string;
  messenger: "phone" | "whatsapp" | "viber";
  in_spain: boolean | null;
};

const CONTACT = "bazarcito:contact";
const MESSENGERS = new Set(["phone", "whatsapp", "viber"]);

function subscribeContact(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === CONTACT) onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function readContact(): string {
  try {
    return localStorage.getItem(CONTACT) ?? "";
  } catch {
    return "";
  }
}

export function useSavedContact(): SavedContact | null {
  const raw = useSyncExternalStore(subscribeContact, readContact, () => "");
  return useMemo(() => {
    if (!raw) return null;
    try {
      const c = JSON.parse(raw) as Partial<SavedContact>;
      if (typeof c.name !== "string" || typeof c.phone !== "string" || !c.name || !c.phone) return null;
      return {
        name: c.name,
        phone: c.phone,
        messenger: MESSENGERS.has(c.messenger ?? "") ? (c.messenger as SavedContact["messenger"]) : "phone",
        in_spain: typeof c.in_spain === "boolean" ? c.in_spain : null,
      };
    } catch {
      return null;
    }
  }, [raw]);
}

export function saveContact(contact: SavedContact) {
  write(CONTACT, contact);
}

export function forgetContact() {
  try {
    localStorage.removeItem(CONTACT);
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event(EVENT));
}
