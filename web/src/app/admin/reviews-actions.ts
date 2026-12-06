"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { adminFetch } from "@/lib/auth";

/** Hides a review from the seller's page and rating, or brings it back; then returns to the same tab. */
export async function setReviewHidden(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const hide = form.get("hide") === "1";
  const tab = hide ? "" : "?hidden=1";
  let failed = false;
  try {
    await adminFetch(`/admin/reviews/${encodeURIComponent(id)}/${hide ? "hide" : "show"}`, { method: "POST" });
  } catch {
    failed = true;
  }
  revalidatePath("/admin/reviews");
  const sep = tab ? "&" : "?";
  redirect(`/admin/reviews${tab}${sep}${failed ? "error=1" : "ok=1"}`);
}
