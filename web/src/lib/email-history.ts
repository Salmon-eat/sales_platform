/** What the admin's send history decides, kept out of the page so it can be tested. */

export const EMAIL_STATUSES = ["queued", "sent", "failed", "skipped"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

// the API's own limits for the search text and the page number
export const MAX_QUERY = 100;
export const MAX_PAGE = 1000;

/** The list as the address asks for it: status null means every status, kind "" every kind. */
export type EmailFilters = {
  q: string;
  kind: string;
  status: EmailStatus | null;
  page: number;
};

/** The badge colour of a letter's status: sent is good, queued waits, failed is bad, skipped is grey. */
export function statusBadge(status: string): string {
  switch (status) {
    case "sent":
      return "badge--active";
    case "queued":
      return "badge--pending";
    case "failed":
      return "badge--rejected";
    default:
      return "badge--muted";
  }
}

/** The filters from the page address, cut to what the API accepts; an unknown kind or status means all. */
export function emailFilters(
  params: { q?: string; kind?: string; status?: string; page?: string },
  kinds: readonly string[],
): EmailFilters {
  return {
    // by characters, as the API counts them, so an emoji is never cut in half
    q: Array.from(params.q ?? "")
      .slice(0, MAX_QUERY)
      .join(""),
    kind: kinds.includes(params.kind ?? "") ? params.kind! : "",
    status: EMAIL_STATUSES.find((status) => status === params.status) ?? null,
    page: Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(params.page)) || 1)),
  };
}

function search(filters: EmailFilters): URLSearchParams {
  const qs = new URLSearchParams();
  if (filters.q) qs.set("q", filters.q);
  if (filters.kind) qs.set("kind", filters.kind);
  if (filters.status) qs.set("status", filters.status);
  if (filters.page > 1) qs.set("page", String(filters.page));
  return qs;
}

/** The address of the page with some filters changed. Another tab starts again from its first page. */
export function historyHref(
  filters: EmailFilters,
  change: Partial<EmailFilters>,
): string {
  const page =
    "status" in change && change.status !== filters.status ? 1 : filters.page;
  const qs = search({ ...filters, page, ...change });
  return `/admin/emails${qs.size ? `?${qs}` : ""}`;
}

/** The API request for the same list. */
export function historyApi(filters: EmailFilters): string {
  return `/admin/emails?${search(filters)}`;
}

/** The number on the "all" tab: every status together. */
export function totalCount(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}
