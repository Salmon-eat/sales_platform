"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { IDLE, navStore, scopeOf, startsNavigation } from "@/lib/navigation-pending";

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

  // the start: a click on a link to another page of the site, or Back/Forward
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as Element | null)?.closest("a");
      if (!anchor) return;
      const link = { href: anchor.href, target: anchor.target, hasDownload: anchor.hasAttribute("download") };
      if (!startsNavigation(e, link, window.location.href)) return;
      // a filter shows its new tick at once (styles in site.css/base.css), before the list comes
      // only the last one: the newer link was built without the earlier click, so it replaces it
      unpick();
      if (anchor.classList.contains("facet")) anchor.setAttribute("data-picking", "");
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
    navStore.finish();
  }, [pathname, search]);

  useEffect(() => {
    const root = document.documentElement;
    if (!nav.pending) {
      root.removeAttribute("data-nav");
      unpick();
      setSlow(false);
      setBar((current) => (current === "running" ? "done" : "idle"));
      const fade = window.setTimeout(() => setBar("idle"), DONE_MS);
      return () => window.clearTimeout(fade);
    }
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
