"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { adminT } from "@/lib/admin-locale";
import { ApiError, apiFetch } from "@/lib/api";
import { adminFetch, getToken } from "@/lib/auth";
import { AUTH_COOKIE, AUTH_COOKIE_MAX_AGE } from "@/lib/auth-constants";
import { SERVICE_REQUEST_STATUSES } from "@/lib/types";

export type LoginState = { error?: string };

type SessionOut = { token: string; expires_at: string };

const LOGIN_ERRORS = { 401: "error_401", 403: "error_403", 429: "error_429", 503: "error_503" } as const;

/** The visitor's address as Caddy wrote it (Caddy overwrites whatever the browser sent). */
async function visitorIp(): Promise<string | undefined> {
  const forwarded = (await headers()).get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim();
  return ip && /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : undefined;
}

type LoginErrors = Partial<Record<number, string>>;

async function startSession(path: string, body: unknown, errors: LoginErrors = LOGIN_ERRORS): Promise<LoginState> {
  const t = await adminT("login");
  let session: SessionOut;
  try {
    // sign-in attempts are limited per visitor IP, not per our server
    session = await apiFetch<SessionOut>(path, { method: "POST", body, clientIp: await visitorIp() });
  } catch (error) {
    const key = error instanceof ApiError ? errors[error.status] : undefined;
    if (key) return { error: t(key as (typeof LOGIN_ERRORS)[keyof typeof LOGIN_ERRORS]) };
    console.error(error);
    return { error: t("error_other") };
  }
  (await cookies()).set(AUTH_COOKIE, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: AUTH_COOKIE_MAX_AGE,
  });
  redirect("/admin");
}

/** Credential (ID token) from the Google button -> API checks it and the email whitelist. */
export async function googleLogin(credential: string): Promise<LoginState> {
  if (typeof credential !== "string" || credential.length < 20) return { error: (await adminT("login"))("error_401") };
  return startSession("/auth/google", { credential });
}

/** Local development without a Google client (ADMIN_DEV_LOGIN, refused by the API in production). */
export async function devLogin(_: LoginState, formData: FormData): Promise<LoginState> {
  return startSession("/auth/dev-login", { email: String(formData.get("email") ?? "") });
}

/** The shared admin name and password while the site is being built (ADMIN_PASSWORD on the server). */
export async function passwordLogin(_: LoginState, formData: FormData): Promise<LoginState> {
  const body = { login: String(formData.get("login") ?? ""), password: String(formData.get("password") ?? "") };
  return startSession("/auth/password", body, { ...LOGIN_ERRORS, 401: "error_password", 403: "error_banned" });
}

// a candidate's request goes through these steps; a request to the team has its own (SERVICE_REQUEST_STATUSES)
const APPLICATION_STATUSES = ["new", "in_progress", "done", "rejected"];

export async function setApplicationStatus(formData: FormData) {
  const id = Number(formData.get("id"));
  const status = String(formData.get("status"));
  if (!Number.isInteger(id) || !APPLICATION_STATUSES.includes(status)) return;
  await adminFetch(`/admin/applications/${id}`, { method: "PATCH", body: { status } });
  revalidatePath("/admin/applications", "layout");
}

export async function setRequestStatus(formData: FormData) {
  const id = Number(formData.get("id"));
  const status = String(formData.get("status"));
  if (!Number.isInteger(id) || !(SERVICE_REQUEST_STATUSES as readonly string[]).includes(status)) return;
  await adminFetch(`/admin/requests/${id}`, { method: "PATCH", body: { status } });
  revalidatePath("/admin/requests", "layout");
}

/** The team's side of a request: who handles it, when the next step is due, a note, the agreed price and
 * the outcome. Only the fields this person changed are sent (the form carries the values it was opened
 * with), so saving a note from an old tab does not undo someone else's new assignee. An empty field
 * clears it. */
export async function saveRequest(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  // a textarea sends CRLF line breaks; compare the text, not the line endings
  const value = (name: string) => String(formData.get(name) ?? "").replace(/\r\n/g, "\n").trim();
  const changed = (name: string) => value(name) !== value(`was_${name}`);
  const body: Record<string, number | string | null> = {};
  if (changed("assignee_id")) {
    const assignee = value("assignee_id");
    body.assignee_id = /^\d+$/.test(assignee) ? Number(assignee) : null;
  }
  if (changed("next_action_on")) {
    const date = value("next_action_on");
    body.next_action_on = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  }
  if (changed("agreed_amount")) {
    const amount = value("agreed_amount");
    body.agreed_amount = /^\d{1,8}$/.test(amount) ? Number(amount) : null;
  }
  if (changed("staff_note")) body.staff_note = value("staff_note").slice(0, 5000);
  if (changed("outcome")) body.outcome = value("outcome").slice(0, 5000);
  if (Object.keys(body).length > 0) {
    await adminFetch(`/admin/requests/${id}`, { method: "PATCH", body });
    revalidatePath("/admin/requests", "layout");
  }
  redirect(`/admin/requests/${id}?saved=1`);
}

/** An admin opens or closes a direction: its block and form show on the site within a minute. */
export async function switchRequestDirection(formData: FormData) {
  const key = String(formData.get("key"));
  if (!/^[a-z]{1,10}$/.test(key)) return;
  await adminFetch(`/admin/request-directions/${key}`, {
    method: "PATCH",
    body: { is_enabled: formData.get("is_enabled") === "true" },
  });
  revalidatePath("/admin/requests", "layout");
}

/** A manager's reply in the site chat: the visitor sees it in the chat widget. */
export async function replyInChat(formData: FormData) {
  const id = Number(formData.get("id"));
  const text = String(formData.get("text") ?? "").trim();
  if (!Number.isInteger(id) || !text) return;
  await adminFetch(`/admin/applications/${id}/messages`, { method: "POST", body: { text } });
  revalidatePath("/admin/applications", "layout");
}

/** GDPR erasure on request (admins only): contacts disappear from all the person's applications. */
export async function erasePerson(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  const result = await adminFetch<{ erased: number }>(`/admin/applications/${id}/erase`, { method: "POST" });
  revalidatePath("/admin/applications", "layout");
  redirect(`/admin/applications/${id}?erased=${result.erased}`);
}

async function endSession(path: "/auth/logout" | "/auth/logout-all") {
  const token = await getToken();
  if (token) {
    // a session that is already gone is fine here
    await apiFetch(path, { method: "POST", token }).catch(() => undefined);
  }
  (await cookies()).delete(AUTH_COOKIE);
  redirect("/admin/login");
}

export async function logout() {
  await endSession("/auth/logout");
}

/** admin spec §1: "Sign out on all devices", e.g. after a lost phone. */
export async function logoutEverywhere() {
  await endSession("/auth/logout-all");
}
