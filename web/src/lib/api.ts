import "server-only";

import { cache } from "react";

import type {
  CompanyCard,
  ContentBlock,
  Home,
  Lang,
  ListingDetail,
  ListingStats,
  LocationRef,
  RequestDirection,
  ResolveOut,
  SearchResponse,
  SitemapPage,
  Taxonomy,
} from "./types";
import { isClosedConnection } from "./closed-connection";
import type { Tariffs } from "./tariffs";

const API_URL = process.env.API_INTERNAL_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** FastAPI `detail`: a string or a list of validation errors. */
    public readonly detail?: unknown,
  ) {
    super(message);
  }
}

/** Pages that show reviews of sellers (a seller's page, a firm's page): hiding a review drops them. */
export const REVIEWS_TAG = "reviews";

type FetchOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  token?: string;
  /** Seconds for ISR data cache; `false` = always fresh (SSR). */
  revalidate?: number | false;
  /** Cache tags, so an admin action can drop the cached answer at once (see REVIEWS_TAG). */
  tags?: string[];
  /** Admin UI language: names of professions, cities etc. come back in it. */
  lang?: string;
  /** The visitor's IP (from Caddy), so per-IP limits such as sign-in attempts apply to them, not to us. */
  clientIp?: string;
};

/** `path` is relative to the API version root, e.g. "/auth/me" -> /v1/auth/me. */
export async function apiFetch<T>(
  path: string,
  { method = "GET", body, token, revalidate = false, tags, lang, clientIp }: FetchOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (lang) headers["Accept-Language"] = lang;
  if (clientIp) headers["X-Forwarded-For"] = clientIp;

  const send = (signal?: AbortSignal) =>
    fetch(`${API_URL}/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      ...(revalidate === false || token ? { cache: "no-store" } : { next: { revalidate, tags } }),
    });
  let res: Response;
  try {
    res = await send();
  } catch (error) {
    // a reading request whose kept-alive connection the API had just closed is safe to send once more;
    // without it the header lost its section tabs now and then (the page fell back to no sections)
    if (method !== "GET" || !isClosedConnection(error)) throw error;
    // a signal of its own: Next.js dedupes same GETs during a render, rejected ones too, and would hand
    // the retry the same failure without asking the API again
    res = await send(new AbortController().signal);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, `${method} /v1${path} -> ${res.status}`, body?.detail);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Search with filters and facets. `params` = the page query (tier 2/3, q, sort, page, category, location). */
/** `revalidate` > 0 only for static pages (the home catalog); list pages are rendered per request. */
export function searchListings(lang: string, section: string, params: [string, string][], revalidate: number | false = false) {
  const qs = new URLSearchParams([["lang", lang], ["section", section], ["per_page", "20"], ...params]);
  return searchByQuery(qs.toString(), revalidate);
}

/** The same search without a section: one query across the whole board. */
export function searchEverything(lang: string, params: [string, string][], perPage = 24) {
  const qs = new URLSearchParams([["lang", lang], ["per_page", String(perPage)], ...params]);
  return searchByQuery(qs.toString(), false);
}

/** Memoized per request by the query string: callers build fresh params arrays, which cache() would
 * tell apart, so the page's metadata and its body would search twice. */
const searchByQuery = cache((qs: string, revalidate: number | false) =>
  apiFetch<SearchResponse>(`/listings?${qs}`, { revalidate }),
);

/** Firms matching the same words as an ad search: "legal services in Málaga" is usually a firm. */
export const searchCompanies = cache((lang: string, q: string, limit = 3) => {
  const qs = new URLSearchParams({ lang, q, per_page: String(limit) });
  return apiFetch<{ items: CompanyCard[]; total: number }>(`/companies?${qs}`, { revalidate: 60 });
});

/** Working firms with a category in the section ("inmobiliaria": the estate agents on the site). Not
 * cached, so a firm taken down disappears at once. An empty list when the API cannot be reached: the
 * block is a bonus, never a reason to break the page. */
export const sectionFirms = cache((lang: string, sectionKey: string, limit = 5) => {
  const qs = new URLSearchParams({ lang, section: sectionKey, per_page: String(limit) });
  return apiFetch<{ items: CompanyCard[]; total: number }>(`/companies?${qs}`).catch(() => ({
    items: [] as CompanyCard[],
    total: 0,
  }));
});

/** Path without the language prefix -> what the page is. Memoized per request (metadata + page). */
export const resolvePath = cache((lang: string, path: string) =>
  apiFetch<ResolveOut>(`/resolve?lang=${lang}&path=${encodeURIComponent(path)}`, { revalidate: 60 }),
);

export const getListingDetail = cache((id: number, lang: string) =>
  apiFetch<ListingDetail>(`/listings/${id}?lang=${lang}`, { revalidate: 60 }),
);

export const getContent = cache((key: string, lang: string) =>
  apiFetch<ContentBlock>(`/content/${key}?lang=${lang}`, { revalidate: 300 }),
);

/** Sitemap pages are large (up to 40k URLs), so they bypass the data cache; the route handler caches the XML. */
export function getSitemapPage(lang: string, kind: "lists" | "listings", page = 1) {
  return apiFetch<SitemapPage>(`/sitemaps/${lang}/${kind}?page=${page}`);
}

export function getSitemapIndex() {
  return apiFetch<Record<Lang, { lists: number; listings: number }>>("/sitemaps/index", { revalidate: 3600 });
}

/** Everything the home page needs in one call (the API caches it for a minute). */
export const getHome = cache((lang: string) =>
  apiFetch<Home>(`/home?lang=${lang}`, { revalidate: 60 }),
);

export function getListingStats(category?: string) {
  return apiFetch<ListingStats>(`/listings/stats${category ? `?category=${category}` : ""}`, { revalidate: 60 });
}

/** Memoized per request: the header and the page both need it. */
/** The directions taking requests to the team now, with their forms; a minute old at most, so a direction
 * the admin switches off soon stops showing its block. */
export const getRequestDirections = cache(() => apiFetch<RequestDirection[]>("/request-directions", { revalidate: 60 }));

/** The price lists and the promote buttons: the admin refreshes this tag when a price changes. */
export const TARIFFS_TAG = "tariffs";

/** Both price lists, with names and features in the visitor's language. */
export const getTariffs = cache((lang: string) =>
  apiFetch<Tariffs>(`/tariffs?lang=${lang}`, { revalidate: 300, tags: [TARIFFS_TAG] }),
);

export const getTaxonomy = cache((lang: string) => apiFetch<Taxonomy>(`/taxonomy?lang=${lang}`, { revalidate: 300 }));

export function getProvinces(lang: string) {
  return apiFetch<LocationRef[]>(`/locations/provinces?lang=${lang}`, { revalidate: 3600 });
}

export function getPopularLocations(lang: string, limit = 50) {
  return apiFetch<LocationRef[]>(`/locations/popular?lang=${lang}&limit=${limit}`, { revalidate: 3600 });
}

/** For pages that must still render (build time, API hiccup); ISR refreshes them later. */
/** The API said "busy, try again" (503): the server is overloaded or restarting, nothing is broken. */
export function isBusy(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503;
}

export async function orFallback<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.warn(`[api] using fallback: ${error instanceof Error ? error.message : error}`);
    return fallback;
  }
}
