"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { IDLE, looksSwitched, navStore, scopeOf, startsNavigation, TOGGLE_ATTR, waitsForPage } from "@/lib/navigation-pending";

/** a page that comes this fast needs no bar: it would only flicker */
const SHOW_AFTER_MS = 150;
/** past this the visitor hears the connection is slow, not that the site is broken */
const SLOW_AFTER_MS = 8_000;
/** a page that never comes (an error, a lost connection) lets the bar go */
const GIVE_UP_MS = 30_000;
/** how long the full bar stays before it fades */
const DONE_MS = 300;

type Bar = "idle" | "running" | "done";

const subscribe = navStore.subscribe;
const snapshot = navStore.get;
const serverSnapshot = () => IDLE;

/** the filter shown as picked ahead of its page (data-picking) goes back to how the page drew it */
const unpick = () => document.querySelectorAll("[data-picking]").forEach((el) => el.removeAttribute("data-picking"));
/** the links of one choice: a kind can have a tile and a line in the catalogue */
const toggleLinks = (key: string) => [...document.querySelectorAll<HTMLAnchorElement>(`a[${TOGGLE_ATTR}="${CSS.escape(key)}"]`)];

function useOnline(): boolean {
  // the server cannot know; assume online, then ask the browser once it runs
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * What the visitor sees while a page is on its way: a thin bar at the top, the results dimmed when a
 * filter of the list changed (the <html data-nav="list"> styles in base.css), a word after a long
 * wait, and a banner while the device is offline. One piece for the whole site.
 */
export function NavigationFeedback() {
  const t = useTranslations("navigation");
  const nav = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const online = useOnline();
  const [bar, setBar] = useState<Bar>("idle");
  const [slow, setSlow] = useState(false);
  // the page React shows now, to tell Back to another page from Back to a #spot on this one
  const shown = useRef("");
  // choices clicked while a page was coming, to click again once it is in (lib/navigation-pending)
  const waiting = useRef<string[]>([]);
  // the page they wait for: another one started meanwhile (clear all, a form, Back) lets them go
  const waitingFor = useRef(0);
  // the choice whose page is coming now: its click counts in how the waiting ones look
  const coming = useRef<string | null>(null);
  // the clicks still waiting keep their new look
  const markWaiting = () => {
    const clicks = [...(coming.current === null ? [] : [coming.current]), ...waiting.current];
    new Set(clicks).forEach((key) => toggleLinks(key).forEach((link) => link.toggleAttribute("data-picking", looksSwitched(clicks, key))));
  };

  // the start: a click on a link to another page of the site, or Back/Forward
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as Element | null)?.closest("a");
      if (!anchor) return;
      const link = { href: anchor.href, target: anchor.target, hasDownload: anchor.hasAttribute("download") };
      if (!startsNavigation(e, link, window.location.href)) return;
      const toggle = anchor.getAttribute(TOGGLE_ATTR);
      if (waitsForPage(toggle, navStore.get())) {
        // the list is still coming: this link knows nothing of the click before, so it waits for that list
        e.preventDefault();
        e.stopPropagation();
        waiting.current = [...waiting.current, toggle];
        waitingFor.current = navStore.get().id;
        markWaiting();
        return;
      }
      // a choice shows its new look at once (styles in site.css/base.css), before the list comes
      unpick();
      if (toggle !== null) anchor.setAttribute("data-picking", "");
      coming.current = toggle;
      navStore.start(scopeOf(anchor));
    };
    const onHistory = () => {
      // read the query the way useSearchParams writes it, so "a,b" and "a%2Cb" are one page
      const query = new URLSearchParams(window.location.search).toString();
      if (window.location.pathname + (query ? `?${query}` : "") !== shown.current) navStore.start("page");
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onHistory);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onHistory);
    };
  }, []);

  // the end: the new address is in
  useEffect(() => {
    shown.current = pathname + (search ? `?${search}` : "");
    const landed = navStore.get();
    navStore.finish();
    coming.current = null;
    if (landed.id !== waitingFor.current) waiting.current = [];
    // the next waiting choice, on the page that came: its link now knows the earlier clicks (one the new
    // page no longer has, or one that leads nowhere now, is let go)
    while (waiting.current.length) {
      const [next, ...rest] = waiting.current;
      waiting.current = rest;
      toggleLinks(next)[0]?.click();
      if (!navStore.get().pending) continue;
      waitingFor.current = navStore.get().id;
      markWaiting();
      break;
    }
  }, [pathname, search]);

  useEffect(() => {
    const root = document.documentElement;
    if (!nav.pending) {
      root.removeAttribute("data-nav");
      unpick();
      // a page that never came lets the waiting clicks go too
      waiting.current = [];
      setSlow(false);
      setBar((current) => (current === "running" ? "done" : "idle"));
      const fade = window.setTimeout(() => setBar("idle"), DONE_MS);
      return () => window.clearTimeout(fade);
    }
    markWaiting();
    const show = window.setTimeout(() => {
      setBar("running");
      root.setAttribute("data-nav", nav.scope);
    }, SHOW_AFTER_MS);
    const late = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    const stop = window.setTimeout(() => navStore.finish(nav.id), GIVE_UP_MS);
    return () => [show, late, stop].forEach((timer) => window.clearTimeout(timer));
  }, [nav]);

  return (
    <>
      <div className="nav-bar" data-state={bar} aria-hidden="true" />
      <div className="nav-notices" role="status" aria-live="polite">
        {!online ? (
          <p className="nav-notice nav-notice--offline">{t("offline")}</p>
        ) : slow ? (
          <p className="nav-notice">{t("slow")}</p>
        ) : null}
      </div>
    </>
  );
}
