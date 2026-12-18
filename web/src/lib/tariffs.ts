/**
 * The price lists of Citobazar and Citobazar PRO: what GET /v1/tariffs returns, and the pure rules the
 * tariff pages and the admin share (how a price reads, what a plan's button does, euros typed in a form).
 * Money is always integer cents; the API translates names and features.
 */
import type { Locale } from "@/i18n/routing";
import { type AppRoute, localizedPath, PRO_REQUEST_ANCHOR } from "@/lib/routes";

export type PlanLine = "citobazar" | "pro";
export type PlanAction = "post" | "choose" | "request" | "quote";
export type PlanPeriod = "month" | "year" | "once";
export type ServiceUnit = "hire" | "month" | "once";
export type PromotionEffect = "bump" | "highlight" | "top" | "company_top";

export type Plan = {
  key: string;
  line: PlanLine;
  name: string;
  /** null: an individual price, agreed with the team */
  price: number | null;
  period: PlanPeriod | null;
  max_ads: number | null;
  features: string[];
  highlighted: boolean;
  action: PlanAction;
};

export type Promotion = {
  key: string;
  name: string;
  price: number;
  days: number;
  effect: PromotionEffect;
  target: "listing" | "company";
};

/** A service of the ANDEHUD team: a fixed price, a range, "from" a price, or on request. */
export type ServiceItem = {
  key: string;
  name: string;
  price: number | null;
  price_to: number | null;
  unit: ServiceUnit | null;
};

export type StartOffer = {
  starts_on: string;
  ends_on: string | null;
  base_free: boolean;
  paid_promotion: boolean;
};

export type Tariffs = {
  currency: string;
  start_offer: StartOffer | null;
  plans: Plan[];
  promotions: Promotion[];
  services: ServiceItem[];
};

export const EMPTY_TARIFFS: Tariffs = {
  currency: "EUR",
  start_offer: null,
  plans: [],
  promotions: [],
  services: [],
};

/** "4,99 €", "99 €", "1 200 €": cents shown only when there are some. */
export function formatMoney(cents: number, locale: Locale): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    // "€" in every language (Ukrainian and Russian would otherwise write "EUR")
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

/** How a service's price reads; the page puts the words ("from", "on request") around the numbers. */
export type ServicePrice =
  | { type: "fixed"; amount: string }
  | { type: "range"; from: string; to: string }
  | { type: "from"; amount: string }
  | { type: "onRequest" };

export function servicePrice(
  service: Pick<ServiceItem, "price" | "price_to">,
  locale: Locale,
): ServicePrice {
  const { price, price_to: to } = service;
  if (price === null) return { type: "onRequest" };
  if (to !== null && to > price) {
    // "500–1 200 €": the currency sign once, after the range
    const bare = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    return {
      type: "range",
      from: bare.format(price / 100),
      to: formatMoney(to, locale),
    };
  }
  return to === null
    ? { type: "from", amount: formatMoney(price, locale) }
    : { type: "fixed", amount: formatMoney(price, locale) };
}

/** What a plan's button does: a link (with the label to use) or the "coming soon" button. */
export type PlanButton =
  | {
      type: "link";
      href: string;
      label: "createAd" | "leaveRequest" | "getOffer";
    }
  | { type: "soon" };

export function planButton(
  plan: Pick<Plan, "action" | "line">,
  locale: Locale,
): PlanButton {
  if (plan.action === "post")
    return {
      type: "link",
      href: path(locale, { type: "static", key: "publish" }),
      label: "createAd",
    };
  // payments are not open yet: choosing a plan waits (owner's decision, 2026-12-18)
  if (plan.action === "choose") return { type: "soon" };
  // PRO plans go to the team's request form; a Citobazar plan "on request" goes to the contact page
  const href =
    plan.line === "pro"
      ? `${path(locale, { type: "agency", key: "pro" })}#${PRO_REQUEST_ANCHOR}`
      : path(locale, { type: "static", key: "contact" });
  return {
    type: "link",
    href,
    label: plan.action === "quote" ? "getOffer" : "leaveRequest",
  };
}

function path(locale: Locale, route: AppRoute): string {
  return localizedPath(locale, route);
}

/** Whole months the start offer lasts ("the first 3 months"), or null when it has no end yet. */
export function offerMonths(
  offer: Pick<StartOffer, "starts_on" | "ends_on">,
): number | null {
  if (!offer.ends_on) return null;
  const [y1, m1, d1] = offer.starts_on.split("-").map(Number);
  const [y2, m2, d2] = offer.ends_on.split("-").map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return months > 0 ? months : null;
}

/** A plan that costs money once the start offer is over (the chip "after the start period"). */
export function paidAfterStart(
  plan: Pick<Plan, "price">,
  offer: StartOffer | null,
): boolean {
  return Boolean(offer?.base_free) && plan.price !== null && plan.price > 0;
}

export function plansOf(tariffs: Tariffs, line: PlanLine): Plan[] {
  return tariffs.plans.filter((plan) => plan.line === line);
}

// ----------------------------------------------------------------------------------- admin forms

/** "4,99", "4.99", "1 200", "€ 99" -> cents; empty -> null; anything else -> undefined (refuse it). */
export function eurosToCents(text: string): number | null | undefined {
  const clean = text.replace(/[\s\u00a0€]/g, "");
  if (clean === "") return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(clean)) return undefined;
  const [whole, fraction = ""] = clean.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Cents back into what the form field shows: 499 -> "4.99", 9900 -> "99", null -> "". */
export function centsToEuros(cents: number | null): string {
  if (cents === null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** A percentage in basis points (500 = 5 %) for a form field, and back. */
export function basisToPercent(points: number | null): string {
  return points === null ? "" : String(points / 100);
}

export function percentToBasis(text: string): number | null | undefined {
  const clean = text.replace(/[\s%]/g, "").replace(",", ".");
  if (clean === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined;
  const points = Math.round(Number(clean) * 100);
  return points <= 10000 ? points : undefined;
}

/** Text typed one item per line ("features") -> the list, empty lines dropped. */
export function linesOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
