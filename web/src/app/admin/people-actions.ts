"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { adminFetch } from "@/lib/auth";

function back(id: string, params?: Record<string, string>): never {
  const qs = new URLSearchParams(params);
  revalidatePath("/admin/people");
  redirect(`/admin/people/${id}${qs.size ? `?${qs}` : ""}`);
}

/** Switches the account off and takes all its ads down; the reason is kept for the team. */
export async function blockPerson(form: FormData): Promise<void> {
  const id = String(Number(form.get("id")));
  try {
    await adminFetch(`/admin/reports/users/${id}/block`, {
      method: "POST",
      body: { reason: String(form.get("reason") ?? "").trim() },
    });
  } catch {
    back(id, { error: "failed" });
  }
  back(id, { ok: "1" });
}

/** The account works again; its ads stay paused until the owner turns them back on. */
export async function unblockPerson(form: FormData): Promise<void> {
  const id = String(Number(form.get("id")));
  try {
    await adminFetch(`/admin/reports/users/${id}/unblock`, { method: "POST" });
  } catch {
    back(id, { error: "failed" });
  }
  back(id, { ok: "1" });
}
