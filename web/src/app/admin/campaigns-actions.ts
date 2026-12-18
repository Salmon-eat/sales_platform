"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApiError } from "@/lib/api";
import { adminFetch } from "@/lib/auth";
import { campaignInput } from "@/lib/letter-editor";

function back(
  id: string | number | null,
  params: Record<string, string>,
): never {
  const qs = new URLSearchParams(params);
  if (id) qs.set("id", String(id));
  revalidatePath("/admin/campaigns");
  redirect(`/admin/campaigns?${qs}`);
}

/** A new draft, or a change to a draft. */
export async function saveCampaign(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  let saved: { id: number } | null = null;
  try {
    saved = id
      ? await adminFetch<{ id: number }>(`/admin/campaigns/${id}`, {
          method: "PUT",
          body: campaignInput(form),
        })
      : await adminFetch<{ id: number }>("/admin/campaigns", {
          method: "POST",
          body: campaignInput(form),
        });
  } catch {
    back(id || null, { error: "failed" });
  }
  back(saved.id, { ok: "saved" });
}

export async function deleteCampaign(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  try {
    await adminFetch(`/admin/campaigns/${id}`, { method: "DELETE" });
  } catch {
    back(id, { error: "failed" });
  }
  back(null, { ok: "deleted" });
}

/** A copy to the admin's own address only (the API decides where). */
export async function testCampaign(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  try {
    await adminFetch(`/admin/campaigns/${id}/test`, { method: "POST" });
  } catch {
    back(id, { error: "test" });
  }
  back(id, { ok: "tested" });
}

/** Queues the letters to every subscriber; the form asks to tick a confirmation first. */
export async function sendCampaign(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (form.get("confirm") !== "yes") back(id, { error: "confirm" });
  try {
    await adminFetch(`/admin/campaigns/${id}/send`, {
      method: "POST",
      body: { version: String(form.get("version") ?? "") },
    });
  } catch (error) {
    // somebody changed the draft after this preview: look at it again before sending
    const changed = error instanceof ApiError && error.detail === "changed";
    back(id, { error: changed ? "changed" : "failed" });
  }
  back(id, { ok: "sent" });
}
