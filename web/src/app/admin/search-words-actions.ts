"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { adminFetch } from "@/lib/auth";

function back(params?: Record<string, string>): never {
  const qs = new URLSearchParams(params);
  revalidatePath("/admin/search-words");
  redirect(`/admin/search-words${qs.size ? `?${qs}` : ""}`);
}

/** Approve or reject a suggested search word. Approval may point at a different category than suggested. */
export async function decideWord(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const category = String(form.get("category_id") ?? "").trim();
  // the same thing in the other languages, as the lookup found it; absent for a plain yes
  const words = String(form.get("words") ?? "").trim();
  try {
    await adminFetch(`/admin/search-words/proposals/${id}`, {
      method: "POST",
      body: {
        action: String(form.get("action") ?? "ignore"),
        category_id: category ? Number(category) : null,
        words: words ? JSON.parse(words) : null,
      },
    });
  } catch {
    back({ error: "failed" });
  }
  back({ ok: "1" });
}

/** Run the nightly collection now instead of waiting for the 03:20 run. */
export async function collectWords(): Promise<void> {
  try {
    await adminFetch("/admin/search-words/collect", { method: "POST", body: {} });
  } catch {
    back({ error: "failed" });
  }
  back({ ok: "1" });
}
