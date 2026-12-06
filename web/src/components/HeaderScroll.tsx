"use client";

import { useEffect } from "react";

/**
 * Lives inside the header and tells the styles two things: how tall the header is (--header-h, for
 * whatever sticks under it) and whether the page has left the top (data-scrolled: the header turns
 * solid and casts a shadow). Draws nothing.
 */
export function HeaderScroll() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!header) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--header-h", `${header.offsetHeight}px`);
    const mark = () => header.toggleAttribute("data-scrolled", window.scrollY > 4);
    const resize = new ResizeObserver(measure);
    resize.observe(header);
    measure();
    mark();
    window.addEventListener("scroll", mark, { passive: true });
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", mark);
    };
  }, []);
  return null;
}
