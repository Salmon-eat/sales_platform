"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import {
  commissionBody,
  type Parsed,
  planBody,
  productBody,
  promoCodeBody,
  startOfferBody,
  subscriptionBody,
} from "@/lib/admin-tariffs";
import { ApiError, TARIFFS_TAG } from "@/lib/api";
import { adminFetch } from "@/lib/auth";

type Tab = "plans" | "products" | "offers" | "codes" | "commissions";

const ENDPOINTS: Record<Tab, string> = {
  plans: "/admin/plans",
  products: "/admin/products",
  offers: "/admin/start-offers",
  codes: "/admin/promo-codes",
  commissions: "/admin/commissions",
};

function back(path: string, params: Record<string, string>): never {
  revalidatePath(path);
  redirect(`${path}?${new URLSearchParams(params)}`);
}

/** The API's own reason ("plan_exists", "unknown_user"...) when it gives one, else "failed". */
function reason(error: unknown): string {
  if (error instanceof ApiError && typeof error.detail === "string")
    return error.detail;
  if (error instanceof ApiError && error.status === 403) return "forbidden";
  return "failed";
}

/** One form on the tariffs page: create (no id) or edit (id), then back to the same tab. */
async function save(
  tab: Tab,
  form: FormData,
  parse: (isNew: boolean) => Parsed<object>,
): Promise<void> {
  const id = String(form.get("id") ?? "");
  const isNew = id === "";
  const parsed = parse(isNew);
  const stay = { tab, ...(isNew ? { new: "1" } : { edit: id }) };
  if (!parsed.ok)
    back("/admin/tariffs", { ...stay, error: "field", field: parsed.error });
  try {
    await adminFetch(
      isNew ? ENDPOINTS[tab] : `${ENDPOINTS[tab]}/${encodeURIComponent(id)}`,
      {
        method: isNew ? "POST" : "PATCH",
        body: parsed.body,
      },
    );
  } catch (error) {
    back("/admin/tariffs", { ...stay, error: reason(error) });
  }
  // the price lists and promote buttons are cached for a few minutes: show the new prices now
  updateTag(TARIFFS_TAG);
  back("/admin/tariffs", { tab, ok: "1" });
}

export async function savePlan(form: FormData): Promise<void> {
  await save("plans", form, (isNew) => planBody(form, isNew));
}

export async function saveProduct(form: FormData): Promise<void> {
  await save("products", form, (isNew) => productBody(form, isNew));
}

export async function saveStartOffer(form: FormData): Promise<void> {
  await save("offers", form, () => startOfferBody(form));
}

export async function savePromoCode(form: FormData): Promise<void> {
  await save("codes", form, (isNew) => promoCodeBody(form, isNew));
}

/** Commissions are a fixed list: they are only edited (their key is the id). */
export async function saveCommission(form: FormData): Promise<void> {
  await save("commissions", form, () => commissionBody(form));
}

export async function assignSubscription(form: FormData): Promise<void> {
  const parsed = subscriptionBody(form);
  if (!parsed.ok)
    back("/admin/subscriptions", { error: "field", field: parsed.error });
  try {
    await adminFetch("/admin/subscriptions", {
      method: "POST",
      body: parsed.body,
    });
  } catch (error) {
    back("/admin/subscriptions", { error: reason(error) });
  }
  back("/admin/subscriptions", { ok: "assigned" });
}

export async function cancelSubscription(form: FormData): Promise<void> {
  const id = Number(form.get("id"));
  try {
    await adminFetch(`/admin/subscriptions/${id}/cancel`, { method: "POST" });
  } catch (error) {
    back("/admin/subscriptions", { error: reason(error) });
  }
  back("/admin/subscriptions", { ok: "cancelled" });
}
