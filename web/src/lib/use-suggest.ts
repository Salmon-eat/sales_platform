"use client";

import { useEffect, useState } from "react";

import type { SuggestResponse } from "@/lib/types";

/** don't send a request on every keystroke; wait until the typing pauses (spec §7) */
export const SUGGEST_DEBOUNCE_MS = 150;
/** fewer letters than this say too little to suggest anything */
export const SUGGEST_MIN_CHARS = 2;

/**
 * The autocomplete for what is being typed in a search field (GET /v1/suggest). One request per pause
 * in the typing; a request still on its way when the text changes is cancelled, so an older, slower
 * answer never replaces the newer one.
 */
export function useSuggest(query: string, locale: string): SuggestResponse | null {
  const [found, setFound] = useState<SuggestResponse | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (q.length < SUGGEST_MIN_CHARS) {
      setFound(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/v1/suggest?q=${encodeURIComponent(q)}&lang=${locale}`, { signal: controller.signal });
        if (res.ok) setFound(await res.json());
      } catch {
        // cancelled by newer typing, or the network failed: the previous hints stay
      }
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, locale]);
  return found;
}
