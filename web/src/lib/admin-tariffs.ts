/**
 * The admin's tariff forms: the rows /v1/admin/{plans,products,start-offers,promo-codes,commissions,
 * subscriptions} return, and turning a submitted form into the API body. Prices are typed in euros
 * and sent in cents; names and features are typed per site language (Spanish is required: it is the
 * fallback everywhere).
 */
import { LOCALES } from "@/i18n/routing";
import { eurosToCents, percentToBasis } from "@/lib/tariffs";

export type Texts = Partial<Record<(typeof LOCALES)[number], string>>;

export type AdminPlan = {
  id: number;
  key: string;
  line: "citobazar" | "pro";
  name: Texts;
  price: number | null;
  period: "month" | "year" | "once" | null;
  max_ads: number | null;
  features: Texts[];
  highlighted: boolean;
  action: "post" | "choose" | "request" | "quote";
  active: boolean;
  sort: number;
  updated_at: string;
};

export type AdminProduct = {
  id: number;
  key: string;
  kind: "promotion" | "service";
  name: Texts;
  price: number | null;
  price_to: number | null;
  unit: "hire" | "month" | "once" | null;
  days: number;
  effect: "bump" | "highlight" | "top" | "company_top" | null;
  target: string;
  active: boolean;
  sort: number;
};

export type AdminStartOffer = {
  id: number;
  name: string;
  starts_on: string;
  ends_on: string | null;
  base_free: boolean;
  paid_promotion: boolean;
  active: boolean;
};

export type AdminPromoCode = {
  id: number;
  code: string;
  percent: number | null;
  amount: number | null;
  products: string[];
  starts_on: string | null;
  ends_on: string | null;
  max_uses: number | null;
  uses: number;
  active: boolean;
  created_at: string;
};

export type AdminCommission = {
  key: string;
  percent_min: number | null;
  percent_max: number | null;
  fixed_from: number | null;
  enabled: boolean;
  updated_at: string;
};

export type AdminSubscription = {
  id: number;
  plan_key: string | null;
  plan_name: string | null;
  user_id: number | null;
  company_id: number | null;
  who: string | null;
  price: number | null;
  period: string | null;
  starts_on: string;
  ends_on: string;
  status: "active" | "expired" | "cancelled";
  provider: string;
  note: string | null;
  created_at: string;
  cancelled_at: string | null;
};

export const PLAN_LINES = ["citobazar", "pro"] as const;
export const PLAN_PERIODS = ["month", "year", "once"] as const;
export const PLAN_ACTIONS = ["post", "choose", "request", "quote"] as const;
export const PRODUCT_KINDS = ["promotion", "service"] as const;
export const PRODUCT_UNITS = ["hire", "month", "once"] as const;
export const PRODUCT_EFFECTS = [
  "bump",
  "highlight",
  "top",
  "company_top",
] as const;
export const SUBSCRIPTION_STATES = ["active", "expired", "cancelled"] as const;

/** The text in the admin's language, else Spanish, else any. */
export function textIn(texts: Texts, locale: string): string {
  return (
    texts[locale as keyof Texts] ||
    texts.es ||
    Object.values(texts).find(Boolean) ||
    ""
  );
}

/** What a form gives: FormData has exactly this. */
export type Fields = {
  get(name: string): FormDataEntryValue | null;
  getAll(name: string): FormDataEntryValue[];
};

/** A parsed form: the body for the API, or the first field that is wrong (its name is the error code). */
export type Parsed<T> = { ok: true; body: T } | { ok: false; error: string };

class FieldError extends Error {}

function text(fields: Fields, name: string): string {
  const value = fields.get(name);
  return typeof value === "string" ? value.trim() : "";
}

const checked = (fields: Fields, name: string) => fields.get(name) !== null;

function money(fields: Fields, name: string): number | null {
  const cents = eurosToCents(text(fields, name));
  if (cents === undefined) throw new FieldError(name);
  return cents;
}

function whole(
  fields: Fields,
  name: string,
  { min = 0, max = 1_000_000 } = {},
): number | null {
  const raw = text(fields, name);
  if (raw === "") return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new FieldError(name);
  return value;
}

function oneOf<T extends string>(
  fields: Fields,
  name: string,
  allowed: readonly T[],
): T {
  const value = text(fields, name);
  if (!(allowed as readonly string[]).includes(value))
    throw new FieldError(name);
  return value as T;
}

function optional<T extends string>(
  fields: Fields,
  name: string,
  allowed: readonly T[],
): T | null {
  return text(fields, name) === "" ? null : oneOf(fields, name, allowed);
}

function date(fields: Fields, name: string): string | null {
  const value = text(fields, name);
  if (value === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new FieldError(name);
  return value;
}

/** name_es, name_en ... -> {es, en, ...}; Spanish must be there. */
function names(fields: Fields, prefix: string): Texts {
  const out: Texts = {};
  for (const lang of LOCALES) {
    const value = text(fields, `${prefix}_${lang}`);
    if (value) out[lang] = value;
  }
  if (!out.es) throw new FieldError(`${prefix}_es`);
  return out;
}

/**
 * features_es, features_en ... typed one per line -> [{es, en, ...}, ...], matched by line number.
 * An empty line keeps its place, so a feature missing in one language does not shift the next ones
 * onto it; a line empty in every language is dropped (the API drops it too).
 */
function features(fields: Fields): Texts[] {
  const byLang = LOCALES.map(
    (lang) =>
      [
        lang,
        text(fields, `features_${lang}`)
          .split(/\r?\n/)
          .map((line) => line.trim()),
      ] as const,
  );
  const count = Math.max(0, ...byLang.map(([, lines]) => lines.length));
  const out: Texts[] = [];
  for (let i = 0; i < count; i++) {
    const feature: Texts = {};
    for (const [lang, lines] of byLang) if (lines[i]) feature[lang] = lines[i];
    if (Object.keys(feature).length === 0) continue;
    if (!feature.es) throw new FieldError("features_es");
    out.push(feature);
  }
  return out;
}

// the API keeps keys to 30 characters (orders store the key in a 30-character column)
const KEY = /^[a-z0-9_]{2,30}$/;

function key(fields: Fields): string {
  const value = text(fields, "key");
  if (!KEY.test(value)) throw new FieldError("key");
  return value;
}

function parse<T>(build: () => T): Parsed<T> {
  try {
    return { ok: true, body: build() };
  } catch (error) {
    if (error instanceof FieldError) return { ok: false, error: error.message };
    throw error;
  }
}

/** A plan. A new one carries its key; an edited one never changes it. */
export function planBody(fields: Fields, isNew: boolean) {
  return parse(() => ({
    ...(isNew ? { key: key(fields) } : {}),
    line: oneOf(fields, "line", PLAN_LINES),
    name: names(fields, "name"),
    price: money(fields, "price"),
    period: optional(fields, "period", PLAN_PERIODS),
    max_ads: whole(fields, "max_ads", { min: 1, max: 100_000 }),
    features: features(fields),
    highlighted: checked(fields, "highlighted"),
    action: oneOf(fields, "action", PLAN_ACTIONS),
    active: checked(fields, "active"),
    sort: whole(fields, "sort", { max: 10_000 }) ?? 0,
  }));
}

/** A promotion (needs a price and what it does) or a service of the team. Key and kind never change. */
export function productBody(fields: Fields, isNew: boolean) {
  return parse(() => {
    const kind = isNew ? oneOf(fields, "kind", PRODUCT_KINDS) : null;
    const body = {
      ...(isNew ? { key: key(fields), kind } : {}),
      name: names(fields, "name"),
      price: money(fields, "price"),
      price_to: money(fields, "price_to"),
      unit: optional(fields, "unit", PRODUCT_UNITS),
      days: whole(fields, "days", { max: 365 }) ?? 0,
      effect: optional(fields, "effect", PRODUCT_EFFECTS),
      active: checked(fields, "active"),
      sort: whole(fields, "sort", { max: 10_000 }) ?? 0,
    };
    if (kind === "promotion" && body.price === null)
      throw new FieldError("price");
    if (kind === "promotion" && body.effect === null)
      throw new FieldError("effect");
    if (
      body.price !== null &&
      body.price_to !== null &&
      body.price_to < body.price
    )
      throw new FieldError("price_to");
    return body;
  });
}

export function startOfferBody(fields: Fields) {
  return parse(() => {
    const name = text(fields, "name");
    if (!name) throw new FieldError("name");
    const starts = date(fields, "starts_on");
    if (!starts) throw new FieldError("starts_on");
    const ends = date(fields, "ends_on");
    if (ends && ends < starts) throw new FieldError("ends_on");
    return {
      name,
      starts_on: starts,
      ends_on: ends,
      base_free: checked(fields, "base_free"),
      paid_promotion: checked(fields, "paid_promotion"),
      active: checked(fields, "active"),
    };
  });
}

/** A new code carries its code and discount; an edited one only its limits (the code is given out). */
export function promoCodeBody(fields: Fields, isNew: boolean) {
  return parse(() => {
    const limits = {
      products: fields
        .getAll("products")
        .filter((value): value is string => typeof value === "string"),
      starts_on: date(fields, "starts_on"),
      ends_on: date(fields, "ends_on"),
      max_uses: whole(fields, "max_uses", { min: 1 }),
      active: checked(fields, "active"),
    };
    if (limits.starts_on && limits.ends_on && limits.ends_on < limits.starts_on)
      throw new FieldError("ends_on");
    if (!isNew) return limits;
    const code = text(fields, "code").toUpperCase();
    if (!/^[A-Z0-9-]{3,30}$/.test(code)) throw new FieldError("code");
    const percent = whole(fields, "percent", { min: 1, max: 100 });
    const amount = money(fields, "amount");
    // exactly one kind of discount
    if ((percent === null) === (amount === null || amount === 0))
      throw new FieldError("discount");
    return {
      code,
      percent,
      amount: percent === null ? amount : null,
      ...limits,
    };
  });
}

export function commissionBody(fields: Fields) {
  return parse(() => {
    const min = percentToBasis(text(fields, "percent_min"));
    const max = percentToBasis(text(fields, "percent_max"));
    if (min === undefined) throw new FieldError("percent_min");
    if (max === undefined || (min !== null && max !== null && max < min))
      throw new FieldError("percent_max");
    return {
      percent_min: min,
      percent_max: max,
      fixed_from: money(fields, "fixed_from"),
      enabled: checked(fields, "enabled"),
    };
  });
}

/** A plan given by hand: to a person (by email) or to a firm (by its number). */
export function subscriptionBody(fields: Fields) {
  return parse(() => {
    const email = text(fields, "email").toLowerCase();
    const companyId = whole(fields, "company_id", {
      min: 1,
      max: 2_147_483_647,
    });
    // exactly one of the two
    if (Boolean(email) === (companyId !== null)) throw new FieldError("who");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new FieldError("email");
    const planKey = text(fields, "plan_key");
    if (!KEY.test(planKey)) throw new FieldError("plan_key");
    const months = whole(fields, "months", { min: 1, max: 24 });
    if (months === null) throw new FieldError("months");
    return {
      ...(email ? { email } : { company_id: companyId }),
      plan_key: planKey,
      months,
      starts_on: date(fields, "starts_on"),
      note: text(fields, "note") || null,
    };
  });
}

/** The free period running today, as the site shows it: active, started, not ended; the latest wins. */
export function currentOffer(
  offers: AdminStartOffer[],
  today: string,
): AdminStartOffer | null {
  const running = offers.filter(
    (offer) =>
      offer.active &&
      offer.starts_on <= today &&
      (offer.ends_on === null || offer.ends_on >= today),
  );
  return (
    running.sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0] ?? null
  );
}
