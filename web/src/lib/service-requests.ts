import type { AdminServiceRequest } from "@/lib/types";

/** Whether a company's request for staff came with structured needs (older ones only have free text). The
 * profession alone is not the test: it is gone if its category was deleted, the other fields stay. */
export function hasStaffNeeds(r: AdminServiceRequest): boolean {
  return r.profession !== null || r.headcount !== null;
}

/** A direction's kind of request (a car, a valuation, taxes): the first answer of its form. */
export function needOf(r: AdminServiceRequest): string | null {
  return typeof r.answers.need === "string" ? r.answers.need : null;
}

/** What the request is about in one line: "Driver C+E × 3 · Valencia", "Valuation · Málaga"; null when
 * it says nothing but its comment. */
export function summaryLine(r: AdminServiceRequest, needLabel: (need: string) => string): string | null {
  const need = needOf(r);
  const what = hasStaffNeeds(r)
    ? [r.profession ?? "—", r.headcount ? `× ${r.headcount}` : ""].filter(Boolean).join(" ")
    : need
      ? needLabel(need)
      : null;
  if (!what) return r.province;
  return r.province ? `${what} · ${r.province}` : what;
}

/** The words a direction's form uses: field labels, their options, and its own kinds of request. */
export type FormWords = {
  fields: Record<string, string>;
  options: Record<string, Record<string, string>>;
  /** the label of the "need" field and its options, which differ per direction */
  need?: string;
  needs?: Record<string, string>;
};

/** A request's answers as label/value lines, in the form's own words; a code the words do not know
 * (a field or option added later) is shown as it is rather than dropped. */
export function answerRows(answers: AdminServiceRequest["answers"], words: FormWords): [string, string][] {
  return Object.entries(answers).map(([key, raw]) => {
    const value = String(raw);
    if (key === "need") return [words.need ?? key, words.needs?.[value] ?? value];
    return [words.fields[key] ?? key, words.options[key]?.[value] ?? value];
  });
}
