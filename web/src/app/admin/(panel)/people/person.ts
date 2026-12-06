/** A site visitor as the admin lists them; the card adds ads, reports and the firm. */
export type PersonRow = {
  id: number;
  email: string | null;
  name: string | null;
  created_at: string;
  last_login_at: string | null;
  is_active: boolean;
  blocked_reason: string | null;
  deleted: boolean;
  ads: number;
  reports_against: number;
};

/** The account's state as one label key: deleted wins over blocked. */
export function accountState(person: Pick<PersonRow, "deleted" | "is_active">) {
  if (person.deleted) return "state_deleted" as const;
  return person.is_active ? ("state_active" as const) : ("state_blocked" as const);
}
