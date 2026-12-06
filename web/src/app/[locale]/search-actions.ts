"use server";

import { revalidatePath } from "next/cache";

import { accountToken } from "@/lib/account";
import { ApiError, apiFetch } from "@/lib/api";
import type { SavedSearch, SearchFrequency } from "@/lib/types";

function reason(error: unknown): string {
  if (error instanceof ApiError) {
    if (typeof error.detail === "string") return error.detail;
    if (error.status === 401) return "signed_out";
  }
  return "generic";
}

export type SaveSearchResult = { ok: true; search: SavedSearch } | { ok: false; error: string };

/** Save this search and get notified about new matches. */
export async function saveSearch(
  input: {
    title: string;
    section_key?: string | null;
    category_slug?: string | null;
    location_slug?: string | null;
    params?: Record<string, string>;
  },
  lang: string,
): Promise<SaveSearchResult> {
  const token = await accountToken();
  if (!token) return { ok: false, error: "signed_out" };
  try {
    const search = await apiFetch<SavedSearch>(`/my/searches?lang=${lang}`, {
      method: "POST",
      body: {
        title: input.title,
        section_key: input.section_key ?? null,
        category_slug: input.category_slug ?? null,
        location_slug: input.location_slug ?? null,
        params: input.params ?? {},
      },
      token,
    });
    revalidatePath("/", "layout");
    return { ok: true, search };
  } catch (error) {
    return { ok: false, error: reason(error) };
  }
}

export async function mySearches(): Promise<SavedSearch[]> {
  const token = await accountToken();
  if (!token) return [];
  return apiFetch<SavedSearch[]>("/my/searches", { token }).catch(() => []);
}

/** Alerts on or off; with a frequency, also how often they come (left out: it stays as it was).
 * False when the change did not reach the server, so the page can put the old choice back. */
export async function setSearchNotify(id: number, notify: boolean, frequency?: SearchFrequency): Promise<boolean> {
  const token = await accountToken();
  if (!token) return false;
  const saved = await apiFetch(`/my/searches/${id}/notify`, { method: "POST", body: { notify, frequency }, token })
    .then(() => true)
    .catch(() => false);
  revalidatePath("/", "layout");
  return saved;
}

export async function deleteSearch(id: number): Promise<void> {
  const token = await accountToken();
  if (!token) return;
  await apiFetch(`/my/searches/${id}`, { method: "DELETE", token }).catch(() => undefined);
  revalidatePath("/", "layout");
}
