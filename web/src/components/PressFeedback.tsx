"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** what counts as a button: these get the pressed look (styles in base.css, [data-pressed]) */
const PRESSABLE =
  'button, .btn, .chip, .kind-tile, .picker-tile, .tab, .icon-button, .bottom-nav-item, [role="button"]';
/** long enough to see a press that starts no work */
const BRIEF_MS = 180;
/** a link whose page never comes (an error, a download) lets go after this */
const LINK_MAX_MS = 10_000;

const press = (el: HTMLElement) => el.setAttribute("data-pressed", "");
const release = (el: HTMLElement) => el.removeAttribute("data-pressed");
const busy = (el: HTMLElement) =>
  (el instanceof HTMLButtonElement && el.disabled) || el.getAttribute("aria-busy") === "true";

/**
 * Every button looks pressed in when clicked and stays so while the work it started runs: a button
 * held disabled or aria-busy by its form until the request ends, a link until its page arrives. One
 * place for the whole site, so no component keeps a pressed state of its own.
 */
export function PressFeedback() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  // a new page: the links that led here are done
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("a[data-pressed]").forEach(release);
  }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(PRESSABLE);
      if (!el || (el instanceof HTMLButtonElement && el.disabled)) return;
      press(el);
      if (el instanceof HTMLAnchorElement) {
        // a new tab, or a link to this very page or a spot on it: no navigation here to wait for
        const to = new URL(el.href, location.href);
        const here = to.origin + to.pathname + to.search === location.origin + location.pathname + location.search;
        const away = e.ctrlKey || e.metaKey || e.shiftKey || el.target === "_blank";
        setTimeout(() => release(el), here || away ? BRIEF_MS : LINK_MAX_MS);
        return;
      }
      // the click handler runs after this one; look once React has drawn its answer
      setTimeout(() => {
        if (!busy(el)) return release(el);
        const watch = new MutationObserver(() => {
          if (busy(el)) return;
          watch.disconnect();
          release(el);
        });
        watch.observe(el, { attributes: true, attributeFilter: ["disabled", "aria-busy"] });
      }, BRIEF_MS);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
