import type { UserRole } from "./types";

/** The roles an admin can give to a member of the team, least access first. */
export const TEAM_ROLES = ["moderator", "manager", "admin"] as const satisfies readonly UserRole[];
export type TeamRole = (typeof TEAM_ROLES)[number];

export function asTeamRole(value: unknown): TeamRole | null {
  return TEAM_ROLES.find((role) => role === value) ?? null;
}

/** Which part of the admin a role opens. The API checks every request again; this keeps menus and
 * pages from offering what the API would refuse. */
export type AdminArea = "team" | "staff" | "admin";

const AREAS: Record<AdminArea, readonly UserRole[]> = {
  // moderation, reports and reviews
  team: TEAM_ROLES,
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
