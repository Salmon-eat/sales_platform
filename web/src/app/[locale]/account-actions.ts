"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { ApiError, apiFetch } from "@/lib/api";
import { ACCOUNT_COOKIE, ACCOUNT_COOKIE_MAX_AGE } from "@/lib/account-constants";
import { accountFetch, accountToken } from "@/lib/account";
import type { Account } from "@/lib/types";

export type SignInState = { ok?: boolean; error?: string };

type SessionOut = { token: string; expires_at: string; user: Account };

/** API answers with a short word ("wrong_code"); the page turns it into a sentence in the visitor's language. */
function reason(error: unknown): string {
  if (error instanceof ApiError) {
    const detail = typeof error.detail === "string" ? error.detail : "";
    if (detail) return detail;
    if (error.status === 429) return "too_many";
    if (error.status === 503) return "unavailable";
  }
  return "generic";
}

async function keepSession(session: SessionOut, ids: number[]): Promise<void> {
  (await cookies()).set(ACCOUNT_COOKIE, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ACCOUNT_COOKIE_MAX_AGE,
  });
  // what the browser kept for a guest moves into the account
  if (ids.length) {
    await apiFetch("/account/favorites", {
      method: "PUT",
      body: { ids: ids.slice(0, 200) },
      token: session.token,
    }).catch(() => undefined);
  }
}

/** Step one: email a sign-in code (behind the anti-bot check, since it sends an email). */
export async function requestCode(email: string, lang: string, captcha: string | null): Promise<SignInState> {
  try {
    await apiFetch("/account/code", { method: "POST", body: { email, lang, captcha } });
    return { ok: true };
  } catch (error) {
    return { error: reason(error) };
  }
}

/** Step two: the emailed code signs in (and creates the account on the first sign-in). */
export async function signInWithCode(
  email: string,
  code: string,
  lang: string,
  favorites: number[] = [],
  newsletter = false,
): Promise<SignInState> {
  try {
    const session = await apiFetch<SessionOut>("/account/session", {
      method: "POST",
      body: { email, code, lang, newsletter },
    });
    await keepSession(session, favorites);
    return { ok: true };
  } catch (error) {
    return { error: reason(error) };
  }
}

export async function signInWithGoogle(
  credential: string,
  lang: string,
  favorites: number[] = [],
  newsletter = false,
): Promise<SignInState> {
  try {
    const session = await apiFetch<SessionOut>("/account/google", {
      method: "POST",
      body: { credential, lang, newsletter },
    });
    await keepSession(session, favorites);
    return { ok: true };
  } catch (error) {
    return { error: reason(error) };
  }
}

export async function signOut(): Promise<void> {
  const token = await accountToken();
  if (token) await apiFetch("/account/logout", { method: "POST", token }).catch(() => undefined);
  (await cookies()).delete(ACCOUNT_COOKIE);
  revalidatePath("/", "layout");
}

/** Used directly as a <form action>: returns nothing, and the page re-renders with the new data. */
export async function updateProfile(formData: FormData): Promise<void> {
  const token = await accountToken();
  if (!token) return;
  const body = {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim() || null,
  };
  await apiFetch("/account/me", { method: "PATCH", body, token }).catch(() => undefined);
  revalidatePath("/", "layout");
}

/** The email notice about waiting messages, switched on its own: the switch saves as soon as it moves. */
export async function setNotifyEmail(on: boolean): Promise<void> {
  const token = await accountToken();
  if (!token) return;
  await apiFetch("/account/me", { method: "PATCH", body: { notify_email: on }, token }).catch(() => undefined);
  revalidatePath("/", "layout");
}

/** GDPR: self-service account deletion, no email request needed. */
/** The newsletter switch: on emails a confirming link (subscribed once it is followed), off leaves. */
export async function setNewsletter(on: boolean): Promise<void> {
  const token = await accountToken();
  if (!token) return;
  // the log keeps the language of the page the person said yes on
  const lang = await getLocale();
  await apiFetch("/account/newsletter", { method: "POST", body: { on, lang }, token }).catch(() => undefined);
  revalidatePath("/", "layout");
}

export async function deleteAccount(): Promise<void> {
  const token = await accountToken();
  if (token) await apiFetch("/account/me", { method: "DELETE", token }).catch(() => undefined);
  (await cookies()).delete(ACCOUNT_COOKIE);
  revalidatePath("/", "layout");
}

/** The site chat this browser keeps becomes the signed-in visitor's, so the team's reply also reaches
 * them by email. A guest's call does nothing; a failure is not the visitor's concern. */
export async function claimSupportChat(token: string): Promise<void> {
  await accountFetch(`/account/support-chat/${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
}
