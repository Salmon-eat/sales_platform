"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";

import { ApiError } from "@/lib/api";
import { adminFetch } from "@/lib/auth";

function back(key: string, lang: string, params: Record<string, string>): never {
  const path = `/admin/content/${encodeURIComponent(key)}`;
  revalidatePath(path);
  redirect(`${path}?${new URLSearchParams({ lang, ...params })}`);
}

/** One language of one page text. The browser has already checked the JSON (ContentForm); this is the
 * same check for a request that skipped it. */
export async function saveContent(form: FormData): Promise<void> {
  const key = String(form.get("key") ?? "");
  const lang = String(form.get("lang") ?? "");
  let data: unknown;
  try {
    data = JSON.parse(String(form.get("data") || "{}"));
  } catch {
    back(key, lang, { error: "failed" });
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) back(key, lang, { error: "failed" });
  try {
    await adminFetch(`/admin/content/${encodeURIComponent(key)}/${lang}`, {
      method: "PUT",
      body: { title: String(form.get("title") ?? ""), body: String(form.get("body") ?? ""), data },
    });
  } catch (error) {
    // a session that ran out sends the editor to the sign-in page, not to a generic error
    unstable_rethrow(error);
    back(key, lang, { error: error instanceof ApiError && error.detail === "data_shape" ? "shape" : "failed" });
  }
  back(key, lang, { ok: "saved" });
}

/** The original text from the code again, at once (a language the team added is removed). */
export async function restoreContent(form: FormData): Promise<void> {
  const key = String(form.get("key") ?? "");
  const lang = String(form.get("lang") ?? "");
  try {
    await adminFetch(`/admin/content/${encodeURIComponent(key)}/${lang}/original`, { method: "POST" });
  } catch (error) {
    unstable_rethrow(error);
    back(key, lang, { error: "failed" });
  }
  back(key, lang, { ok: "original" });
}
