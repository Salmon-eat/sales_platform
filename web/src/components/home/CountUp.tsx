"use client";

import { useEffect, useRef } from "react";

import { formatProStat, PRO_STATS, type ProStat } from "./pro-stats";

const DURATION_MS = 1600;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** A figure that runs up from zero the first time it comes into view. The page is rendered with the
 * final number, so it is right without JavaScript, for search engines and for people who switched
 * animations off. The banner sits below the fold, so the drop to zero happens before anyone sees it. */
export function CountUp({ locale, statKey }: { locale: string; statKey: ProStat["key"] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const stat = PRO_STATS.find((s) => s.key === statKey)!;
  const final = formatProStat(locale, stat, stat.value);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const run = () => {
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION_MS);
        el.textContent = formatProStat(locale, stat, stat.value * easeOut(t));
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        run();
      },
      { threshold: 0.6 },
    );
    // zero before it is seen, so the run starts from the bottom rather than jumping back
    el.textContent = formatProStat(locale, stat, 0);
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.textContent = final;
    };
  }, [locale, stat, final]);

  return (
    <span ref={ref}>
      {final}
    </span>
  );
}
