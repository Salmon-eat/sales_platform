"use server";

import { revalidatePath } from "next/cache";

import { accountToken } from "@/lib/account";
import { ApiError, apiFetch, TARIFFS_TAG } from "@/lib/api";
import type { Order, ServicePrices } from "@/lib/types";

function reason(error: unknown): string {
  if (error instanceof ApiError) {
    if (typeof error.detail === "string") return error.detail;
    if (error.status === 401) return "signed_out";
  }
  return "generic";
}

/** The price list is the same for everybody, so it is cached like any other public data. */
export async function getPrices(lang: string): Promise<ServicePrices> {
  return apiFetch<ServicePrices>(`/services?lang=${lang}`, { revalidate: 300, tags: [TARIFFS_TAG] }).catch(() => ({
    products: [],
    card_payments: false,
  }));
}

export async function myOrders(): Promise<Order[]> {
  const token = await accountToken();
  if (!token) return [];
  return apiFetch<Order[]>("/my/orders", { token }).catch(() => []);
}

export type OrderResult =
  | { ok: true; order: Order; checkout?: string }
  | { ok: false; error: string };

/** Order an extra, with a promo code if the person has one. When card payments are configured, the
 * response also has the Stripe checkout link; a code that makes it free switches the extra on at once. */
export async function buy(product: string, targetId: number, promoCode?: string): Promise<OrderResult> {
  const token = await accountToken();
  if (!token) return { ok: false, error: "signed_out" };
  try {
    const order = await apiFetch<Order>("/my/orders", {
      method: "POST",
      body: { product, target_id: targetId, promo_code: promoCode?.trim() || null },
      token,
    });
    revalidatePath("/", "layout");
    if (order.status === "paid") return { ok: true, order };
    try {
      const { url } = await apiFetch<{ url: string }>(`/my/orders/${order.id}/checkout`, {
        method: "POST",
        token,
      });
      return { ok: true, order, checkout: url };
    } catch {
      // card payments are not configured yet: the order waits for staff to confirm a bank transfer
      return { ok: true, order };
    }
  } catch (error) {
    return { ok: false, error: reason(error) };
  }
}
