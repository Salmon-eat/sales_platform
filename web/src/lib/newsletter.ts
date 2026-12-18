/** What the newsletter page shows, read from its address: a letter's leave link waiting for its
 * button (?unsubscribe=), the outcome after the button (?done=), or nothing in particular. */
export type NewsletterView =
  | { type: "leave"; token: string }
  | { type: "result"; result: NewsletterResult }
  | { type: "about" };

export type NewsletterResult = "left" | "expired";

const TOKEN = /^[A-Za-z0-9_.-]{10,200}$/;
const RESULTS: readonly NewsletterResult[] = ["left", "expired"];

export function newsletterView(query: Record<string, string | string[] | undefined>): NewsletterView {
  const one = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  const token = one("unsubscribe");
  if (token && TOKEN.test(token)) return { type: "leave", token };
  const done = one("done");
  if (done && (RESULTS as readonly string[]).includes(done)) return { type: "result", result: done as NewsletterResult };
  return { type: "about" };
}

/** The outcome the leave button leads to. */
export function resultOf(done: boolean): NewsletterResult {
  return done ? "left" : "expired";
}
