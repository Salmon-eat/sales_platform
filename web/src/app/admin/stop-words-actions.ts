"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApiError } from "@/lib/api";
import { adminFetch } from "@/lib/auth";

function back(params?: Record<string, string>): never {
  const qs = new URLSearchParams(params);
  revalidatePath("/admin/stop-words");
  redirect(`/admin/stop-words${qs.size ? `?${qs}` : ""}`);
}

/** A new word for the list; the API stores it the way ad texts are compared. */
export async function addStopWord(form: FormData): Promise<void> {
  try {
    await adminFetch("/admin/stop-words", {
      method: "POST",
      body: { group: String(form.get("group") ?? ""), word: String(form.get("word") ?? "") },
    });
  } catch (error) {
    back({ error: error instanceof ApiError && error.status === 409 ? "exists" : "failed" });
  }
  back({ ok: "1" });
}

export async function removeStopWord(form: FormData): Promise<void> {
  try {
    await adminFetch(`/admin/stop-words/${Number(form.get("id"))}`, { method: "DELETE" });
  } catch {
    back({ error: "failed" });
  }
  back({ ok: "1" });
}
