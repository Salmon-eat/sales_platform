/** The admin's letter editor and campaigns: what the forms send and how API refusals read. */

export const LETTER_FIELDS = [
  "subject",
  "title",
  "intro",
  "button",
  "note",
] as const;
export type LetterField = (typeof LETTER_FIELDS)[number];

/** The texts of one letter as the API takes them; an empty field means "our default". */
export function letterTextsInput(form: FormData): Record<LetterField, string> {
  return Object.fromEntries(
    LETTER_FIELDS.map((field) => [field, String(form.get(field) ?? "").trim()]),
  ) as Record<LetterField, string>;
}

/** What the editor shows after a save the API refused: the reasons, and what was typed. */
export type LetterTextsState = {
  problems?: string[];
  values?: Record<LetterField, string>;
  failed?: boolean;
  // counts refusals, so the form is drawn anew with the typed values each time
  attempt?: number;
};

/** One reason the API refused a text: "subject: unknown {titel}", "title: braces", "note: too_long". */
export type Problem =
  | { type: "unknown"; field: string; name: string }
  | { type: "braces"; field: string }
  | { type: "tooLong"; field: string };

export function readProblem(line: string): Problem | null {
  const match = /^(\w+): (.+)$/.exec(line);
  if (!match) return null;
  const [, field, reason] = match;
  const unknown = /^unknown \{(.*)\}$/.exec(reason);
  if (unknown) return { type: "unknown", field, name: unknown[1] };
  if (reason === "braces") return { type: "braces", field };
  if (reason === "too_long") return { type: "tooLong", field };
  return null;
}

/** The problem lines out of an API refusal ({detail: {problems: [...]}}), or none. */
export function problemsOf(detail: unknown): string[] {
  if (detail && typeof detail === "object" && "problems" in detail) {
    const problems = (detail as { problems: unknown }).problems;
    if (Array.isArray(problems))
      return problems.filter((p): p is string => typeof p === "string");
  }
  return [];
}

/** A campaign as the API takes it; an empty button is no button. */
export function campaignInput(form: FormData) {
  const text = (key: string) => String(form.get(key) ?? "").trim();
  return {
    lang: text("lang") || "es",
    subject: text("subject"),
    title: text("title"),
    body: text("body"),
    button_label: text("button_label") || null,
    button_url: text("button_url") || null,
  };
}
