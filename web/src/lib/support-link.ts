/** The query parameter of a support letter's button: it opens the site chat on that conversation. */
export const SUPPORT_PARAM = "support";

// the API makes chat tokens with secrets.token_urlsafe: letters, digits, - and _
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

/** The conversation a support letter points at, or null when the address carries none (or junk). */
export function supportToken(search: string): string | null {
  const token = new URLSearchParams(search).get(SUPPORT_PARAM);
  return token && TOKEN.test(token) ? token : null;
}

/** The same address without the token, so it does not stay in the bar, history or a shared link. */
export function withoutSupportToken(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(SUPPORT_PARAM);
  return url.toString();
}
