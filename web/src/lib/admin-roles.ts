import type { UserRole } from "./types";

/** Which part of the admin a role opens. The API checks every request again; this keeps menus and
 * pages from offering what the API would refuse. */
export type AdminArea = "team" | "staff" | "admin";

const AREAS: Record<AdminArea, readonly UserRole[]> = {
  // moderation, reports and reviews
  team: ["moderator", "manager", "admin"],
  // candidates, employers, listings, money, content
  staff: ["manager", "admin"],
  // people, audit, personal data
  admin: ["admin"],
};

export function canOpen(role: UserRole, area: AdminArea): boolean {
  return AREAS[area].includes(role);
}

/** Where a moderator lands: the dashboard is staff work. */
export const MODERATOR_HOME = "/admin/moderation";
