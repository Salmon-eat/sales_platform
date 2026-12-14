/** Viewing and quote requests to an ad's author (api: app.services.contact_requests). Pure rules the form
 * and the chat share; no React here. */

import type { RequestEvent, RequestKind, RequestStep } from "@/lib/types";

export const MAX_REQUEST_PHOTOS = 3;
export const MAX_REQUEST_DESCRIPTION = 2000;
export const MAX_REQUEST_LOCATION = 200;
/** a viewing is a real appointment: no further ahead than the API takes (MAX_AHEAD) */
export const MAX_DAYS_AHEAD = 90;

const SPAIN = "Europe/Madrid";

/** Minutes Madrid is ahead of UTC at this moment (60 in winter, 120 in summer). */
function madridOffset(at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SPAIN,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(at));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"));
  return Math.round((wall - Math.floor(at / 60000) * 60000) / 60000);
}

function pad(n: number): string {
  return String(Math.abs(n)).padStart(2, "0");
}

/**
 * A date and time picked on the form ("2026-12-20", "18:30") mean Spain's clock, whoever picks them:
 * the ad is in Spain. Returned as ISO with Madrid's offset that day, so the API stores the right moment.
 */
export function madridIso(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const wall = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  // the offset of the moment itself: guess with the wall time, then correct once (enough across DST)
  let offset = madridOffset(wall);
  offset = madridOffset(wall - offset * 60000);
  const sign = offset >= 0 ? "+" : "-";
  const iso = `${date}T${time}:00${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
  // the hour the clocks skip in spring (02:00–02:59 on the last Sunday of March) does not exist in
  // Spain: read back, it would be another time, so it is refused rather than moved
  return madridWall(Date.parse(iso)) === `${date} ${time}` ? iso : null;
}

/** "YYYY-MM-DD HH:MM" on Madrid's clock at this moment. */
function madridWall(at: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SPAIN,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(at));
  const n = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${n("year")}-${n("month")}-${n("day")} ${n("hour")}:${n("minute")}`;
}

/** Today in Spain as "YYYY-MM-DD", the first day the date field offers. */
export function madridToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SPAIN }).format(now);
}

/** The last day the date field offers. */
export function lastViewingDay(now: Date = new Date()): string {
  return madridToday(new Date(now.getTime() + MAX_DAYS_AHEAD * 86400000));
}

/** A proposed moment shown on Spain's clock in the reader's language. */
export function formatMadrid(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: SPAIN }).format(
    new Date(iso),
  );
}

/** API refusals the form explains in words; anything else is the generic error. */
const KNOWN_ERRORS = [
  "request_open",
  "request_not_offered",
  "request_changed",
  "request_step_not_allowed",
  "proposed_at_out_of_range",
  "proposed_at_passed",
  "answer_required",
  "own_listing",
  "blocked",
  "photo",
  "captcha",
  "limit",
  "signed_out",
] as const;
export type RequestError = (typeof KNOWN_ERRORS)[number] | "generic";

/** What went wrong, from the API's status and detail. */
export function requestErrorOf(status: number, detail: unknown): RequestError {
  if (status === 429) return "limit";
  if (status === 401) return "signed_out";
  if (status === 413 || status === 415) return "photo";
  if (typeof detail === "string" && (KNOWN_ERRORS as readonly string[]).includes(detail)) {
    return detail as RequestError;
  }
  return "generic";
}

/** The chat line of a request step: which words to use, and whether a moment goes with it. */
export function eventKey(kind: RequestKind, event: RequestEvent): `${RequestKind}_${RequestEvent["action"]}` {
  return `${kind}_${event.action}`;
}

/** The order of the buttons: the step forward first, declining last. */
const STEP_ORDER: RequestStep[] = ["confirm", "answer", "counter", "decline", "withdraw"];

export function orderedSteps(steps: RequestStep[]): RequestStep[] {
  return STEP_ORDER.filter((step) => steps.includes(step));
}
