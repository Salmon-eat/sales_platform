"use server";

import { redirect } from "next/navigation";

import { asLocale } from "@/i18n/routing";
import { apiFetch } from "@/lib/api";
import { type NewsletterAction, resultOf } from "@/lib/newsletter";
import { localizedPath } from "@/lib/routes";

/** The button under a letter's link: the API checks the signed token, the page then says how it went. */
export async function followNewsletterLink(formData: FormData): Promise<void> {
  const action: NewsletterAction = formData.get("action") === "unsubscribe" ? "unsubscribe" : "confirm";
  const token = String(formData.get("token") ?? "");
  const locale = asLocale(String(formData.get("locale") ?? ""));
  const answer = await apiFetch<{ done: boolean }>(`/newsletter/${action}?t=${encodeURIComponent(token)}`, {
    method: "POST",
  }).catch(() => ({ done: false }));
  redirect(`${localizedPath(locale, { type: "static", key: "newsletter" })}?done=${resultOf(action, answer.done)}`);
}
