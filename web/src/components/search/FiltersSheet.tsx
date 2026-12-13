"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { whenNearMeStarts } from "@/lib/near-me";
import { followSwipeDown } from "@/lib/swipe-down";

const KEY = "bazarcito:filters-sheet";
const OPEN_EVENT = "bazarcito:open-filters";

/** Opens the filters of the list on screen from elsewhere (the phone side menu, "advanced filters" in the
 * head search): the sheet on a phone, the panel brought into view on a wide screen. */
export function openFilters() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Where the panel was scrolled when a filter was clicked. A city or sector filter opens another page and the
 * panel is drawn anew; without this it would jump back to the top. Kept only for a few seconds, so a new
 * visit to the list starts at the top. */
const kept = { panel: 0, body: 0, at: 0 };
const KEEP_MS = 15_000;

/** On screen, not hidden by CSS: an element with display none has no boxes (works where
 * Element.checkVisibility does not, Safari before 17.4). */
const shown = (el: Element) => el.getClientRects().length > 0;
const TAP_HOLD_MS = 10_000;

type Props = {
  children: ReactNode;
  total: number;
  activeCount: number;
  labels: { filters: string; close: string; show: string };
};

/**
 * Desktop: the filters are a left panel. Mobile: a bottom sheet with "Show N" (spec §5).
 * Every filter is a link, so the page re-renders on tap; the sheet stays open across that navigation.
 */
export function FiltersSheet({ children, total, activeCount, labels }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (Date.now() - kept.at > KEEP_MS) return;
    if (panel.current) panel.current.scrollTop = kept.panel;
    if (body.current) body.current.scrollTop = kept.body;
  }, []);

  // The tapped filter stays under the finger: when the new results redraw the panel, blocks above it may
  // grow or shrink, and Safari (unlike Chrome) does not keep the scroll anchored to what was tapped.
  // The results may arrive in more than one render, so the tap is held for a moment, not for one render.
  const tapped = useRef<{ el: Element; top: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const was = tapped.current;
    if (!was || !was.el.isConnected || Date.now() - was.at > TAP_HOLD_MS) return;
    const shift = was.el.getBoundingClientRect().top - was.top;
    if (Math.abs(shift) < 1) return;
    const sheet = body.current;
    if (sheet && sheet.scrollHeight > sheet.clientHeight) sheet.scrollTop += shift;
    else window.scrollBy(0, shift);
  }, [children]);

  function remember(event: MouseEvent) {
    kept.panel = panel.current?.scrollTop ?? 0;
    kept.body = body.current?.scrollTop ?? 0;
    kept.at = Date.now();
    const link = (event.target as Element).closest("a");
    tapped.current = link ? { el: link, top: link.getBoundingClientRect().top, at: Date.now() } : null;
  }

  // pulled down by its handle (or by its body at the top), the sheet closes
  useEffect(() => {
    if (!open || !panel.current) return;
    return followSwipeDown(panel.current, body.current, () => setOpen(false));
  }, [open]);

  // "near me" chosen in the sheet's own "where" menu: the sheet steps aside for the results
  useEffect(() => whenNearMeStarts(() => setOpen(false)), []);

  useEffect(() => {
    const show = () => {
      // the "Filters" button shows exactly where the filters are a sheet (the same CSS decides both)
      if (button.current && shown(button.current)) return setOpen(true);
      panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      // the first control a visitor can see: the sheet's own head and foot are hidden on a wide screen
      const controls = panel.current?.querySelectorAll<HTMLElement>("summary, a, button, input") ?? [];
      [...controls].find(shown)?.focus({ preventScroll: true });
    };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) === "1") setOpen(true);
    } catch {
      /* storage blocked */
    }
  }, []);

  useEffect(() => {
    try {
      if (open) sessionStorage.setItem(KEY, "1");
      else sessionStorage.removeItem(KEY);
    } catch {
      /* storage blocked */
    }
    document.body.classList.toggle("sheet-open", open);
    return () => document.body.classList.remove("sheet-open");
  }, [open]);

  return (
    <>
      <button ref={button} type="button" className="btn btn--ghost-dark btn--sm filters-button" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={15} aria-hidden /> {labels.filters}
        {activeCount > 0 && <span className="count-badge">{activeCount}</span>}
      </button>
      {open && <div className="sheet-backdrop" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        ref={panel}
        className={open ? "search-filters search-filters--open" : "search-filters"}
        aria-label={labels.filters}
        onClickCapture={remember}
      >
        <span className="sheet-handle" aria-hidden />
        <div className="sheet-head">
          <strong>{labels.filters}</strong>
          <button type="button" className="icon-btn" aria-label={labels.close} onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <div ref={body} className="sheet-body">
          {children}
        </div>
        <div className="sheet-foot">
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={() => setOpen(false)}>
            {labels.show.replace("{count}", String(total))}
          </button>
        </div>
      </aside>
    </>
  );
}
