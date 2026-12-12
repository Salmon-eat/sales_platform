/**
 * Links a crawler should not walk. Every filter combination and every search is its own URL, so a list page
 * links to a near-endless tree of pages; on 2026-12-12 a scraper walked it in all languages and took the
 * site down. Such links stay ordinary links for people, but tell crawlers not to follow them and are not
 * prefetched. Pagination alone (?page=N) stays followable: those pages can be indexed.
 */
export function isCrawlTrap(href: string): boolean {
  const query = href.split("#")[0].split("?")[1];
  if (!query) return false;
  return [...new URLSearchParams(query).keys()].some((key) => key !== "page");
}

/** The props a link gets so crawlers and prefetching skip it when it leads into the trap. */
export function crawlLinkProps(href: string, rel?: string): { rel?: string; prefetch?: false } {
  if (!isCrawlTrap(href)) return rel ? { rel } : {};
  const words = new Set([...(rel ?? "").split(/\s+/).filter(Boolean), "nofollow"]);
  return { rel: [...words].join(" "), prefetch: false };
}

/**
 * robots.txt rules for the same trap: any URL with a query, except one whose only parameter is the page
 * number. Google and Bing pick the longest matching rule, so "Allow: /*?page=" beats "Disallow: /*?", and
 * "Disallow: /*?page=*&" beats the allow again once another parameter follows the page.
 */
export const CRAWL_TRAP_RULES = { allow: ["/*?page="], disallow: ["/*?", "/*?page=*&"] } as const;
