/** What the newsletter page shows, read from its address: a letter's link waiting for its button
 * (?confirm= / ?unsubscribe=), the outcome after the button (?done=), or nothing in particular. */
export type NewsletterView =
  | { type: "link"; action: NewsletterAction; token: string }
  | { type: "result"; result: NewsletterResult }
  | { type: "about" };

export type NewsletterAction = "confirm" | "unsubscribe";
export type NewsletterResult = "confirmed" | "left" | "expired";

const TOKEN = /^[A-Za-z0-9_.-]{10,200}$/;
const RESULTS: readonly NewsletterResult[] = ["confirmed", "left", "expired"];

export function newsletterView(query: Record<string, string | string[] | undefined>): NewsletterView {
  const one = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  for (const action of ["confirm", "unsubscribe"] as const) {
    const token = one(action);
    if (token && TOKEN.test(token)) return { type: "link", action, token };
  }
  const done = one("done");
  if (done && (RESULTS as readonly string[]).includes(done)) return { type: "result", result: done as NewsletterResult };
  return { type: "about" };
}

/** The outcome a followed link leads to. */
export function resultOf(action: NewsletterAction, done: boolean): NewsletterResult {
  if (!done) return "expired";
  return action === "confirm" ? "confirmed" : "left";
}
