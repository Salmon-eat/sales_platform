import type { AdminApplication, ApplicationStatus, RequestKind } from "@/lib/types";

/** API status → message key in admin.applications.status */
export const STATUSES = {
  new: "new",
  in_progress: "inProgress",
  done: "done",
  rejected: "rejected",
} as const satisfies Record<ApplicationStatus, string>;

/** What a row about an ad is, as a key in admin.applications.kind: a job response, or a viewing/quote
 * request to an ad the team posted. */
export function listingKindKey(kind: AdminApplication["kind"]): "response" | RequestKind {
  return kind === "application" ? "response" : kind;
}
