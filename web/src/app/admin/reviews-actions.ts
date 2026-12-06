"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";

import { REVIEWS_TAG } from "@/lib/api";
import { adminFetch } from "@/lib/auth";

/** Hides a review from the seller's page and rating, or brings it back; then returns to the same tab. */
export async function setReviewHidden(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const hide = form.get("hide") === "1";
  let failed = false;
  try {
    await adminFetch(`/admin/reviews/${encodeURIComponent(id)}/${hide ? "hide" : "show"}`, { method: "POST" });
  } catch (error) {
    unstable_rethrow(error); // an expired session goes to the sign-in page, not to "failed"
    failed = true;
  }
  if (!failed) updateTag(REVIEWS_TAG); // visitors see the change now, not when the page cache runs out
  revalidatePath("/admin/reviews");
  const params = new URLSearchParams({ [failed ? "error" : "ok"]: "1" });
  if (!hide) params.set("hidden", "1");
  redirect(`/admin/reviews?${params}`);
}
