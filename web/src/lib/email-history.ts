/** What the admin's send history needs to decide, kept out of the page so it can be tested. */

export const EMAIL_STATUSES = ["queued", "sent", "failed", "skipped"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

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

/** The status from the address, or null for "all" when it is missing or unknown. */
export function emailStatus(value: string | undefined): EmailStatus | null {
  return EMAIL_STATUSES.find((status) => status === value) ?? null;
}
