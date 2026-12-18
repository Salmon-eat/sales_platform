"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApiError } from "@/lib/api";
import { adminFetch } from "@/lib/auth";
import { letterTextsInput, problemsOf } from "@/lib/letter-editor";

/** A test copy of the letter on screen, to the team member's own address only (the API decides where). */
export async function sendTestLetter(form: FormData): Promise<void> {
  const kind = String(form.get("kind") ?? "");
  const lang = String(form.get("lang") ?? "");
  const back = new URLSearchParams({ kind, lang });
  try {
    await adminFetch(
      `/admin/letters/${encodeURIComponent(kind)}/test?lang=${encodeURIComponent(lang)}`,
      {
        method: "POST",
      },
    );
    back.set("sent", "1");
  } catch {
    back.set("error", "1");
  }
  redirect(`/admin/letters?${back}`);
}

/** The team's own wording of one letter in one language; refused texts come back with the reasons. */
export async function saveLetterTexts(form: FormData): Promise<void> {
  const kind = String(form.get("kind") ?? "");
  const lang = String(form.get("lang") ?? "");
  const back = new URLSearchParams({ kind, lang });
  try {
    await adminFetch(textsPath(kind, lang), {
      method: "PUT",
      body: letterTextsInput(form),
    });
    back.set("saved", "1");
  } catch (error) {
    const problems = error instanceof ApiError ? problemsOf(error.detail) : [];
    if (problems.length) back.set("problems", problems.join("\n"));
    else back.set("error", "1");
  }
  revalidatePath("/admin/letters");
  redirect(`/admin/letters?${back}`);
}

/** Back to our default wording of one letter in one language. */
export async function resetLetterTexts(form: FormData): Promise<void> {
  const kind = String(form.get("kind") ?? "");
  const lang = String(form.get("lang") ?? "");
  const back = new URLSearchParams({ kind, lang });
  try {
    await adminFetch(textsPath(kind, lang), { method: "DELETE" });
    back.set("reset", "1");
  } catch {
    back.set("error", "1");
  }
  revalidatePath("/admin/letters");
  redirect(`/admin/letters?${back}`);
}

function textsPath(kind: string, lang: string): string {
  return `/admin/letters/${encodeURIComponent(kind)}/texts?lang=${encodeURIComponent(lang)}`;
}
