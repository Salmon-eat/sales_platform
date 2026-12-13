/** Closing a bottom sheet by pulling it down, as phones' own sheets close. */

/** far enough, or a quick flick: the sheet goes; less springs it back */
export function swipeCloses(pulledPx: number, ms: number): boolean {
  return pulledPx > 100 || (pulledPx > 40 && pulledPx / Math.max(ms, 1) > 0.5);
}

/**
 * Follows a finger pulling the sheet down: from its head (the handle) at any time, from its scrolled body
 * only when that is at its top, so scrolling the filters still scrolls them. Returns the clean-up.
 */
export function followSwipeDown(sheet: HTMLElement, scroller: HTMLElement | null, close: () => void): () => void {
  let start: { y: number; at: number; fromBody: boolean } | null = null;
  let pulled = 0;

  const settle = (to: string, then?: () => void) => {
    sheet.style.transition = "transform 0.18s ease-out";
    sheet.style.transform = to;
    window.setTimeout(() => {
      sheet.style.transition = "";
      sheet.style.transform = "";
      then?.();
    }, 180);
  };
  const onStart = (e: TouchEvent) => {
    const fromBody = Boolean(scroller?.contains(e.target as Node));
    // a sheet scrolled down scrolls; only one at its top is pulled
    if (fromBody && (scroller?.scrollTop ?? 0) > 0) return;
    start = { y: e.touches[0].clientY, at: e.timeStamp, fromBody };
    pulled = 0;
  };
  const onMove = (e: TouchEvent) => {
    if (!start) return;
    const dy = e.touches[0].clientY - start.y;
    if (dy <= 0 && pulled === 0) {
      // a push up on the body is a scroll after all
      if (start.fromBody) start = null;
      return;
    }
    pulled = Math.max(0, dy);
    e.preventDefault();
    sheet.style.transform = `translateY(${pulled}px)`;
  };
  const onEnd = (e: TouchEvent) => {
    if (!start) return;
    const closes = swipeCloses(pulled, e.timeStamp - start.at);
    start = null;
    if (pulled === 0) return;
    if (closes) settle("translateY(100%)", close);
    else settle("translateY(0)");
  };

  sheet.addEventListener("touchstart", onStart, { passive: true });
  // not passive: a pull must not scroll the page behind as well
  sheet.addEventListener("touchmove", onMove, { passive: false });
  sheet.addEventListener("touchend", onEnd);
  sheet.addEventListener("touchcancel", onEnd);
  return () => {
    sheet.removeEventListener("touchstart", onStart);
    sheet.removeEventListener("touchmove", onMove);
    sheet.removeEventListener("touchend", onEnd);
    sheet.removeEventListener("touchcancel", onEnd);
  };
}
