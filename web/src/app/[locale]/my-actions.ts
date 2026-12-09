"use server";

import { revalidatePath } from "next/cache";

import { accountToken } from "@/lib/account";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdStatsData, MyListing, MyListingDetail } from "@/lib/types";

/** What the form sends; the API checks it again, this is only the shape. */
export type AdInput = {
  category_id: number;
  location_id: number;
  lang: string;
  title: string;
  description: string;
  price: number | null;
  price_period: string | null;
  price_kind: "fixed" | "negotiable" | "free" | "from";
  attributes: Record<string, unknown>;
  contact: { name?: string; phone?: string; email?: string; whatsapp?: string };
  /** only where the category asks for it ("Other") */
  other_profession?: string | null;
  /** the exact place on the map; null = only the town */
  pin: { lat: number; lon: number } | null;
};

export type AdResult = { ok: true; listing: MyListingDetail } | { ok: false; error: string };

/** The API answers with a short word ("duplicate_listing"); the page says it in the person's language. */
function reason(error: unknown): string {
  if (error instanceof ApiError) {
    if (typeof error.detail === "string") return error.detail;
    if (Array.isArray(error.detail)) {
      const first = error.detail[0] as { loc?: string[]; msg?: string } | undefined;
      // our own checks answer with a code ("location_required", "attr_required:year"); the form
      // translates it. Anything else is a generic "check the fields".
      const code = first?.msg?.split(":")[0] ?? "";
      if (/^[a-z_]+$/.test(code)) return code;
      return first?.loc?.[1] ? `field:${first.loc[1]}` : "invalid";
    }
    if (error.status === 401) return "signed_out";
    if (error.status === 429) return "too_many";
  }
  return "generic";
}

async function withToken<T>(run: (token: string) => Promise<T>): Promise<T | { ok: false; error: string }> {
  const token = await accountToken();
  if (!token) return { ok: false, error: "signed_out" };
  return run(token);
}

export async function saveAd(input: AdInput, lang: string, id?: number): Promise<AdResult> {
  return withToken(async (token) => {
    try {
      const listing = await apiFetch<MyListingDetail>(
        id ? `/my/listings/${id}?lang=${lang}` : `/my/listings?lang=${lang}`,
        { method: id ? "PUT" : "POST", body: input, token },
      );
      revalidatePath("/", "layout");
      return { ok: true as const, listing };
    } catch (error) {
      return { ok: false as const, error: reason(error) };
    }
  }) as Promise<AdResult>;
}

export async function actOnAd(
  id: number,
  action: "submit" | "close" | "reopen" | "extend",
  lang: string,
): Promise<AdResult> {
  return withToken(async (token) => {
    try {
      const listing = await apiFetch<MyListingDetail>(`/my/listings/${id}/actions?lang=${lang}`, {
        method: "POST",
        body: { action },
        token,
      });
      revalidatePath("/", "layout");
      return { ok: true as const, listing };
    } catch (error) {
      return { ok: false as const, error: reason(error) };
    }
  }) as Promise<AdResult>;
}

export async function deleteAd(id: number): Promise<{ ok: boolean; error?: string }> {
  return withToken(async (token) => {
    try {
      await apiFetch(`/my/listings/${id}`, { method: "DELETE", token });
      revalidatePath("/", "layout");
      return { ok: true };
    } catch (error) {
      return { ok: false, error: reason(error) };
    }
  }) as Promise<{ ok: boolean; error?: string }>;
}

export async function deletePhoto(listingId: number, photoId: number): Promise<{ ok: boolean }> {
  return withToken(async (token) => {
    try {
      await apiFetch(`/my/listings/${listingId}/photos/${photoId}`, { method: "DELETE", token });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }) as Promise<{ ok: boolean }>;
}

/** The author's order of the photos; the first one is the cover. */
export async function orderPhotos(listingId: number, ids: number[]): Promise<{ ok: boolean; error?: string }> {
  return withToken(async (token) => {
    try {
      await apiFetch(`/my/listings/${listingId}/photos/order`, { method: "PUT", body: { ids }, token });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: reason(error) };
    }
  }) as Promise<{ ok: boolean; error?: string }>;
}

export async function myAds(lang: string): Promise<MyListing[]> {
  const token = await accountToken();
  if (!token) return [];
  return apiFetch<MyListing[]>(`/my/listings?lang=${lang}`, { token }).catch(() => []);
}

/** Numbers of one of my ads; null when they could not be read (signed out, not mine, API down). */
export async function getAdStats(id: number, days: AdStatsData["days"]): Promise<AdStatsData | null> {
  const token = await accountToken();
  if (!token) return null;
  return apiFetch<AdStatsData>(`/my/listings/${id}/stats?days=${days}`, { token }).catch(() => null);
}
