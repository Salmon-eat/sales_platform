/**
 * The quick filter over a page's kinds (its tiles and its catalogue): "реф" keeps the refrigerated trucks,
 * "chofer" the drivers. A kind is found by any of its names and synonyms in any language, learned slang
 * too (the API's search_words), and by those of the kinds inside it, so a sector's tile answers for its
 * professions. A slip of one letter is forgiven once four letters are typed.
 */
import { foldText } from "@/lib/option-search";
import { href, type Pairs, setParam } from "@/lib/search-url";
import type { CategoryNode } from "@/lib/types";

/** key of a tile or a catalogue line -> its words, folded and each once */
export type KindIndex = Record<string, string[]>;

/** A page with this many kinds or more gets the quick filter; a short row is read at a glance. Here, not
 * in the client component: a server component reading a client module's constant gets a reference, not
 * the number. */
export const KIND_SEARCH_FROM = 8;

const SPLIT = /[\s,()/.\-–]+/;
/** fewer letters than this match only exactly: "ca" must not stand for "co" */
const FORGIVE_FROM = 4;

/** The words folded the way the query is, each once. */
export function foldWords(words: string[]): string[] {
  return [...new Set(words.map(foldText).filter(Boolean))];
}

/** A kind's own words and those of every kind inside it. */
export function kindWords(node: CategoryNode): string[] {
  const own = node.search_words?.length ? node.search_words : [node.name];
  return [...own, ...(node.children ?? []).flatMap(kindWords)];
}

/** Is b what a gets to with at most one letter changed, added or dropped, or two neighbours swapped? */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let slips = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++slips > 1) return false;
    // two neighbours swapped ("refeer" for "reefer") is one slip too
    if (a.length === b.length && a[i] === b[j + 1] && a[i + 1] === b[j]) {
      i += 2;
      j += 2;
    } else if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return slips + (a.length - i) + (b.length - j) <= 1;
}

/** Does a typed word start one of the words, or nearly (one slip, from FORGIVE_FROM letters)? */
function startsWord(typed: string, word: string): boolean {
  if (word.startsWith(typed)) return true;
  if (typed.length < FORGIVE_FROM) return false;
  return [-1, 0, 1].some((d) => oneSlip(typed, word.slice(0, typed.length + d)));
}

/** Every typed word starts a word of the kind's phrases: "водій реф" finds "водій рефрижератора". */
export function matchesKind(words: string[], query: string): boolean {
  const typed = foldText(query).split(SPLIT).filter(Boolean);
  if (!typed.length) return true;
  const tokens = words.flatMap((w) => w.split(SPLIT));
  return typed.every((t) => tokens.some((w) => startsWord(t, w)));
}

/** The keys the query keeps; null when nothing is typed (everything shows). */
export function shownKinds(index: KindIndex, query: string): Set<string> | null {
  if (!foldText(query)) return null;
  return new Set(Object.keys(index).filter((key) => matchesKind(index[key], query)));
}

/** Nothing among the kinds: the same words as a search of the ads on this list, its other filters kept.
 * The pairs come decoded (URLSearchParams.entries), so a space or a "+" in them stays what it was. */
export function searchAdsHref(path: string, current: Iterable<[string, string]>, query: string): string {
  return href(path, setParam([...current] as Pairs, "q", query.trim()));
}
