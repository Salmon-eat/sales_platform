"use client";

import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { GUEST, type Me, ME_PATH, ME_RESUME_PATH, type MeResume, parseMe, parseMeResume, sameMe } from "@/lib/me";

/**
 * The visitor's own state for every page, asked once per page after it has loaded. The server renders
 * every public page as for a guest, so the HTML is the same for everybody (a CDN can keep it); this
 * provider then fills in the account. The last answer is kept in this browser so that a returning
 * visitor sees their name right after hydration instead of "Sign in" for a moment.
 */

/** "known" = the server has answered for this page; until then `me` may be the cached copy. */
type MeContext = Me & { known: boolean; refresh: () => void };

const Context = createContext<MeContext>({ ...GUEST, known: false, refresh: () => {} });

const CACHE_KEY = "bazarcito:me";

function readCache(): Me {
  try {
    return parseMe(JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null"));
  } catch {
    return GUEST; // storage blocked or a broken value
  }
}

function writeCache(me: Me) {
  try {
    // only what the button shows before the server answers: no email, no message count
    if (me.account) localStorage.setItem(CACHE_KEY, JSON.stringify({ account: { id: me.account.id, name: me.account.name } }));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    /* storage blocked: the next page asks the server again anyway */
  }
}

export function MeProvider({ children }: { children: ReactNode }) {
  // the first render matches the server's guest HTML; the cached copy comes in right after hydration
  const [me, setMe] = useState<Me>(GUEST);
  const [known, setKnown] = useState(false);
  const pathname = usePathname();
  // only the newest request may write: an older, slower answer must not undo a sign-out
  const latest = useRef(0);

  const apply = useCallback((next: Me) => {
    setMe((current) => (sameMe(current, next) ? current : next));
    writeCache(next);
  }, []);

  const refresh = useCallback(() => {
    const ticket = ++latest.current;
    fetch(ME_PATH, { cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: unknown) => {
        if (ticket !== latest.current) return;
        apply(parseMe(body));
        setKnown(true);
      })
      .catch(() => {
        // unconfirmed: never keep showing a cached account (a shared computer, an ended session)
        if (ticket !== latest.current) return;
        apply(GUEST);
        setKnown(true);
      });
  }, [apply]);

  useEffect(() => {
    const cached = readCache();
    setMe((current) => (sameMe(current, cached) ? current : cached));
  }, []);

  // once per page: the unread count changes, and signing in or out ends on another page
  useEffect(() => {
    refresh();
  }, [pathname, refresh]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // another tab signed in or out: follow it
      if (event.key === CACHE_KEY || event.key === null) setMe(readCache());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const value = useMemo(() => ({ ...me, known, refresh }), [me, known, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The visitor's state: `account` is null for a guest (and on the server, always). */
export function useMe(): MeContext {
  return useContext(Context);
}

/** Tells the provider what a private page's server render saw, so the header follows a sign-out, a
 * deleted account or a changed name done by a form on that page (server actions re-render the page,
 * not the shared header). */
export function MeSync({ accountId, name }: { accountId: number | null; name: string | null }) {
  const me = useMe();
  const seenId = me.account?.id ?? null;
  const seenName = me.account?.name ?? null;
  const { known, refresh } = me;
  useEffect(() => {
    if (known && (seenId !== accountId || (accountId !== null && seenName !== name))) refresh();
  }, [known, seenId, seenName, accountId, name, refresh]);
  return null;
}

/** The CV in the signed-in visitor's account, for one-press applying; null for a guest, without a CV,
 * or until it has loaded. Asked only by the pages that use it (vacancies). */
export function useMeResume(lang: string): MeResume | null {
  const id = useMe().account?.id ?? null;
  const [resume, setResume] = useState<MeResume | null>(null);
  useEffect(() => {
    if (id === null) return;
    let live = true;
    fetch(`${ME_RESUME_PATH}?lang=${encodeURIComponent(lang)}`, { cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        if (live) setResume(parseMeResume(body));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, lang]);
  // the server says whose CV it is: after a switch of account the other one's is never shown
  return id !== null && resume?.ownerId === id ? resume : null;
}
