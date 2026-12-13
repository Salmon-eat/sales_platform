"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { adminFetch } from "@/lib/auth";

function back(params?: Record<string, string>): never {
  const qs = new URLSearchParams(params);
  revalidatePath("/admin/moderation");
  redirect(`/admin/moderation${qs.size ? `?${qs}` : ""}`);
}

/** Approve the company page; "verified" (staff have checked its documents) is a second step of its
 * own, so the staff journal tells the two apart. */
export async function approveCompany(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const verified = form.get("verified") !== null;
  try {
    await adminFetch(`/admin/companies/${id}/approve`, { method: "POST" });
    if (verified) await adminFetch(`/admin/companies/${id}/verify`, { method: "POST" });
  } catch {
    back({ error: "failed" });
  }
  // a new firm in the directory, and maybe a business badge on its ads: public pages cached by Next too
  revalidatePath("/", "layout");
  back({ ok: "company" });
}

export async function rejectCompany(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  try {
    await adminFetch(`/admin/companies/${id}/reject`, {
      method: "POST",
      body: {
        reason: String(form.get("reason") ?? "other"),
        note: String(form.get("note") ?? "").trim() || null,
      },
    });
  } catch {
    back({ error: "failed" });
  }
  back({ ok: "company" });
}

/** Mark a firm as checked, or take the check back: its ads show as a business's only while it holds. */
export async function setCompanyVerified(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const action = form.get("verified") === "true" ? "verify" : "unverify";
  const ok = await adminFetch(`/admin/companies/${id}/${action}`, { method: "POST" })
    .then(() => true)
    .catch(() => false);
  // the business badge is on public cards and listing pages too, cached by Next for a minute
  revalidatePath("/", "layout");
  redirect(`/admin/companies?${String(form.get("back") ?? "")}${ok ? "" : "&error=failed"}`);
}
