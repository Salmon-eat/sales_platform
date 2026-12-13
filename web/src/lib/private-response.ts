/** For answers about one visitor: neither a shared cache (CDN) nor the browser may keep them, and a
 * cache in front of the site must not merge visitors whose cookies differ. */
export const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store", Vary: "Cookie" } as const;
