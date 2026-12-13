"use client";

import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { GUEST, type Me, ME_PATH, ME_RESUME_PATH, type MeResume, parseMe, parseMeResume, sameMe } from "@/lib/me";

/**
 * The visitor's own state for every page, asked once per page after it has loaded. The server renders
 * every public page as for a guest, so the HTML is the same for everybody (a CDN can keep it); this
 * provider then fills in the account.
 */

/** `known`: the server has answered at least once. `returning`: not known yet, but this browser was
 * signed in last time, so the account button can say "Account" instead of flashing "Sign in". */
type MeContext = Me & { known: boolean; returning: boolean; refresh: () => void };

const Context = createContext<MeContext>({ ...GUEST, known: false, returning: false, refresh: () => {} });

/** Only a flag: no name or email stays in the browser, so a shared computer shows nobody's identity
 * before the server has confirmed the session. */
const SIGNED_IN_FLAG = "bazarcito:signed-in";

function readFlag(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_FLAG) === "1";
  } catch {
    return false; // storage blocked
  }
}

function writeFlag(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(SIGNED_IN_FLAG, "1");
    else localStorage.removeItem(SIGNED_IN_FLAG);
  } catch {
    /* storage blocked: the button just says "Sign in" until the server answers */
  }
}

export function MeProvider({ children }: { children: ReactNode }) {
  // the first render matches the server's guest HTML
  const [me, setMe] = useState<Me>(GUEST);
  const [known, setKnown] = useState(false);
  const [flagged, setFlagged] = useState(false);
  const pathname = usePathname();
  // only the newest request may write: an older, slower answer must not undo a sign-out
  const latest = useRef(0);

  const refresh = useCallback(() => {
    const ticket = ++latest.current;
    fetch(ME_PATH, { cache: "no-store", credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: unknown) => parseMe(body))
      // unconfirmed is a guest: never keep an account on screen the server did not confirm
      .catch(() => GUEST)
      .then((next) => {
        if (ticket !== latest.current) return;
        setMe((current) => (sameMe(current, next) ? current : next));
        writeFlag(next.account !== null);
        setKnown(true);
      });
  }, []);

  useEffect(() => {
    setFlagged(readFlag());
  }, []);

  // once per page: the unread count changes, and signing in or out ends on another page
  useEffect(() => {
    refresh();
  }, [pathname, refresh]);

  useEffect(() => {
    // another tab signed in or out: ask the server, the flag only says that something changed
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIGNED_IN_FLAG || event.key === null) refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  const value = useMemo(
    () => ({ ...me, known, returning: !known && flagged, refresh }),
    [me, known, flagged, refresh],
  );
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
