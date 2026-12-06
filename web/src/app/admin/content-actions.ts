"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { adminFetch } from "@/lib/auth";

function back(key: string, lang: string, params: Record<string, string>): never {
  const path = `/admin/content/${encodeURIComponent(key)}`;
  revalidatePath(path);
  redirect(`${path}?${new URLSearchParams({ lang, ...params })}`);
}

/** One language of one page text. The structured part is JSON; a typo there is caught before the API. */
export async function saveContent(form: FormData): Promise<void> {
  const key = String(form.get("key") ?? "");
  const lang = String(form.get("lang") ?? "");
  let data: unknown;
  try {
    data = JSON.parse(String(form.get("data") || "{}"));
  } catch {
    back(key, lang, { error: "badJson" });
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) back(key, lang, { error: "badJson" });
  try {
    await adminFetch(`/admin/content/${encodeURIComponent(key)}/${lang}`, {
      method: "PUT",
      body: { title: String(form.get("title") ?? ""), body: String(form.get("body") ?? ""), data },
    });
  } catch {
    back(key, lang, { error: "failed" });
  }
  back(key, lang, { ok: "saved" });
}

/** Drop the "edited" mark: the next deploy's seed puts the original text back. */
export async function restoreContent(form: FormData): Promise<void> {
  const key = String(form.get("key") ?? "");
  const lang = String(form.get("lang") ?? "");
  try {
    await adminFetch(`/admin/content/${encodeURIComponent(key)}/${lang}/original`, { method: "POST" });
  } catch {
    back(key, lang, { error: "failed" });
  }
  back(key, lang, { ok: "original" });
}
