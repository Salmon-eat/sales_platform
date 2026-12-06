import type { AdminEmployerRequest } from "@/lib/types";

/** "Driver C+E × 3 · Valencia": what the company needs in one line, or null for an older request
 * that only has free text. */
export function needsLine(r: AdminEmployerRequest): string | null {
  if (!r.profession) return null;
  const who = r.headcount ? `${r.profession} × ${r.headcount}` : r.profession;
  return r.province ? `${who} · ${r.province}` : who;
}
