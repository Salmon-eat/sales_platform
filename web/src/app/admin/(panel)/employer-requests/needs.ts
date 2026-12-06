import type { AdminEmployerRequest } from "@/lib/types";

/** Whether the request came with structured needs (older ones only have free text). The profession
 * alone is not the test: it is gone if its category was deleted, the other fields stay. */
export function hasNeeds(r: AdminEmployerRequest): boolean {
  return r.profession !== null || r.headcount !== null || r.province !== null;
}

/** "Driver C+E × 3 · Valencia": what the company needs in one line, or null without needs. */
export function needsLine(r: AdminEmployerRequest): string | null {
  if (!hasNeeds(r)) return null;
  const who = [r.profession ?? "—", r.headcount ? `× ${r.headcount}` : ""].filter(Boolean).join(" ");
  return r.province ? `${who} · ${r.province}` : who;
}
