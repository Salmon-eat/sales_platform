"use client";

import dynamic from "next/dynamic";

/** The map, fetched with its library and tiles only when a page opens it. */
export const LazyMap = dynamic(() => import("./LeafletMap").then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => <div className="site-map site-map--loading" aria-hidden />,
});
