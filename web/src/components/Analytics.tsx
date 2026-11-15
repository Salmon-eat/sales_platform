"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { track } from "@/lib/analytics";
import { markViewed, rememberSearch } from "@/lib/saved";

/** Page views and the time a page was actually visible (a background tab does not count). */
export function Analytics() {
  const pathname = usePathname();

  useEffect(() => {
    let visibleSince: number | null = document.visibilityState === "visible" ? Date.now() : null;
    let visibleMs = 0;
    let sent = false;
    track("page_view");

    const pause = () => {
      if (visibleSince !== null) visibleMs += Date.now() - visibleSince;
      visibleSince = null;
    };
    const leave = () => {
      if (sent) return;
      pause();
      sent = true;
      // React dev mode mounts effects twice; a "visit" of a few ms is not a real page view
      // on client navigation the address has already changed: report the page that was left
      if (visibleMs >= 300) track("page_leave", { duration_ms: visibleMs, path: pathname });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        visibleSince = Date.now();
        return;
      }
      pause();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", leave);
      leave(); // client-side navigation to another page
    };
  }, [pathname]);

  return null;
}

/** The query and how many ads came back. Combined with the ad opened next, this lets the site learn
 * that people who search "холодильник" (fridge) end up in Home & Garden and suggest the word for that
 * category without a manual edit. The search is also added to this browser's recent searches, with
 * this page's URL, however the visitor got here (typed, picked, followed a link). */
export function TrackSearch({ q, found }: { q: string; found: number }) {
  useEffect(() => {
    if (!q.trim()) return;
    track("search", { props: { q: q.slice(0, 60), found } });
    rememberSearch(q, `${window.location.pathname}${window.location.search}`);
  }, [q, found]);
  return null;
}

/** Card page: records a view for the views -> applications stats; in this browser the job's cards
 * then show it as opened. */
export function TrackListingView({ listingId }: { listingId: number }) {
  useEffect(() => {
    track("listing_view", { listing_id: listingId });
    markViewed(listingId);
  }, [listingId]);
  return null;
}
