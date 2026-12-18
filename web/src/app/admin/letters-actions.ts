"use server";

import { redirect } from "next/navigation";

import { adminFetch } from "@/lib/auth";

/** A test copy of the letter on screen, to the team member's own address only (the API decides where). */
export async function sendTestLetter(form: FormData): Promise<void> {
  const kind = String(form.get("kind") ?? "");
  const lang = String(form.get("lang") ?? "");
  const back = new URLSearchParams({ kind, lang });
  try {
    await adminFetch(
      `/admin/letters/${encodeURIComponent(kind)}/test?lang=${encodeURIComponent(lang)}`,
      {
        method: "POST",
      },
    );
    back.set("sent", "1");
  } catch {
    back.set("error", "1");
  }
  redirect(`/admin/letters?${back}`);
}
