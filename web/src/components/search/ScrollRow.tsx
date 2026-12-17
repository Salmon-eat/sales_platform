"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

type Props = {
  className: string;
  label: string;
  children: ReactNode;
  /** the words of a button that lays the whole row out in lines, and of the one that folds it back */
  unfold?: { more: string; less: string };
};

/**
 * One row that scrolls sideways, with an arrow on each side while there is more to see that way;
 * the mouse wheel scrolls it too.
 * The current item ([aria-current]) is brought into view on the first paint. With `unfold`, a row with more
 * than fits gets a button under it that shows every item at once (the client's "Ver todos", 2026-12-18).
 */
export function ScrollRow({ className, label, children, unfold }: Props) {
  const t = useTranslations("search");
  const row = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ back: false, ahead: false });
  const [unfolded, setUnfolded] = useState(false);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    // a pixel of slack: zoomed pages scroll to fractions
    setMore({ back: el.scrollLeft > 1, ahead: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const current = el.querySelector<HTMLElement>("[aria-current]");
    if (current && current.offsetLeft + current.offsetWidth > el.clientWidth) {
      el.scrollLeft = current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2;
    }
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    // tiles hidden or shown again (the quick filter of the kinds) change what is left to scroll to
    const tiles = new MutationObserver(measure);
    tiles.observe(el, { childList: true, subtree: true });
    // a mouse wheel turns the row sideways; at either end the page scrolls on as usual
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const room = e.deltaY > 0 ? el.scrollWidth - el.clientWidth - el.scrollLeft : el.scrollLeft;
      if (room <= 1) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      watch.disconnect();
      tiles.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, [measure]);

  // most of a row per click, so the last tile seen stays on screen as a landmark
  const go = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: "smooth" });

  const arrows = !unfolded;
  return (
    <div className="scroll-row">
      {arrows && more.back && (
        <button type="button" className="scroll-row__arrow scroll-row__arrow--back" onClick={() => go(-1)} aria-label={t("scrollBack")}>
          <ChevronLeft size={20} aria-hidden />
        </button>
      )}
      <nav ref={row} className={unfolded ? `${className} scroll-row--unfolded` : className} aria-label={label} onScroll={measure}>
        {children}
      </nav>
      {arrows && more.ahead && (
        <button type="button" className="scroll-row__arrow scroll-row__arrow--ahead" onClick={() => go(1)} aria-label={t("scrollMore")}>
          <ChevronRight size={20} aria-hidden />
        </button>
      )}
      {unfold && (unfolded || more.back || more.ahead) && (
        <button type="button" className="scroll-row__unfold" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? unfold.less : unfold.more}
        </button>
      )}
    </div>
  );
}
