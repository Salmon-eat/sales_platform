/**
 * The visitor's own state (signed in or not, their name, waiting messages). Public pages never render it
 * on the server, so their HTML is the same for everybody and can be cached; the browser asks
 * GET /api/me after the page has loaded. This module holds only the shape and pure rules, shared by the
 * route handler and the client provider.
 */

/** The address the browser asks for the visitor's state. */
export const ME_PATH = "/api/me";
/** The CV summary for one-press applying; only vacancy pages ask for it. */
export const ME_RESUME_PATH = "/api/me/resume";

/** Only what the shared header and buttons show: no phone, no settings. */
export type MeAccount = { id: number; name: string | null; email: string | null };

export type Me = { account: MeAccount | null; unread: number };

/** A CV kept in the account, as the quick "apply" box shows it. `ownerId` is the account the server
 * found by the same cookie, so a page never shows a CV of an account it does not show. */
export type MeResume = { ownerId: number; title: string; hasFile: boolean };

export const GUEST: Me = { account: null, unread: 0 };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const textOrNull = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

/** Trims a full account (API or a cached copy) down to what pages may show; anything malformed is a guest. */
export function toMeAccount(value: unknown): MeAccount | null {
  if (!isObject(value) || !Number.isInteger(value.id)) return null;
  return { id: value.id as number, name: textOrNull(value.name), email: textOrNull(value.email) };
}

/** Reads the answer of GET /api/me (or a cached copy of it); anything unexpected is a guest. */
export function parseMe(value: unknown): Me {
  if (!isObject(value)) return GUEST;
  const account = toMeAccount(value.account);
  if (!account) return GUEST;
  const unread = Number.isInteger(value.unread) && (value.unread as number) > 0 ? (value.unread as number) : 0;
  return { account, unread };
}

/** Reads the answer of GET /api/me/resume; null when there is no usable CV. */
export function parseMeResume(value: unknown): MeResume | null {
  if (!isObject(value) || !Number.isInteger(value.ownerId)) return null;
  if (typeof value.title !== "string" || value.title === "") return null;
  return { ownerId: value.ownerId as number, title: value.title, hasFile: value.hasFile === true };
}

/** Whether two states would draw the same: saves a re-render and a write to storage. */
export function sameMe(a: Me, b: Me): boolean {
  return (
    a.unread === b.unread &&
    a.account?.id === b.account?.id &&
    a.account?.name === b.account?.name &&
    a.account?.email === b.account?.email
  );
}

/** The short label on the header's account button: the first name, else a general word. */
export function accountLabel(account: MeAccount, fallback: string): string {
  return account.name?.trim().split(/\s+/)[0] || fallback;
}

/** The full name in the button's tooltip, else the email, else a general word. */
export function accountTitle(account: MeAccount, fallback: string): string {
  return account.name?.trim() || account.email || fallback;
}

/** Someone signed in, or signed in on this device before: they get "Account", a guest gets
 * "Sign in" and "Register". */
export function knownHere(account: MeAccount | null, returning: boolean): boolean {
  return Boolean(account) || returning;
}

/** What the header's account button says and where it leads. `returning`: the server has not answered
 * yet, but this browser was signed in last time: a neutral word, no identity, instead of "Sign in". */
export function accountButton(
  account: MeAccount | null,
  returning: boolean,
  words: { account: string; signIn: string },
): { label: string; title: string; toAccount: boolean } {
  if (account) {
    return { label: accountLabel(account, words.account), title: accountTitle(account, words.account), toAccount: true };
  }
  const known = knownHere(account, returning);
  const label = known ? words.account : words.signIn;
  return { label, title: label, toAccount: known };
}

/** The number on the messages badge; nothing at zero, and no wide badge for a huge count. */
export function unreadBadge(unread: number): string | null {
  if (unread <= 0) return null;
  return unread > 99 ? "99+" : String(unread);
}
