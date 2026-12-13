import { defineRouting } from "next-intl/routing";

// Internal codes are ISO 639-1 ("uk" = Ukrainian) so hreflang/html lang stay valid for Google;
// the URL prefix for Ukrainian is /ua.
// The order is the order of the language menu.
export const LOCALES = ["es", "en", "pt", "fr", "de", "uk", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

// Local guard instead of next-intl's hasLocale: next-intl's AppConfig types depend on this file.
export function isLocale(value: string | undefined): value is Locale {
  return (LOCALES as readonly string[]).includes(value ?? "");
}

/** Main language of the product: x-default in hreflang and the language crawlers get on "/". */
export const X_DEFAULT_LOCALE: Locale = "es";

const envDefault = process.env.NEXT_PUBLIC_DEFAULT_LOCALE;

export const routing = defineRouting({
  locales: LOCALES,
  // uk while developing, es in production (see .env.example).
  defaultLocale: isLocale(envDefault) ? envDefault : X_DEFAULT_LOCALE,
  localePrefix: { mode: "always", prefixes: { uk: "/ua" } },
  // The language comes from the URL alone. No cookie on page responses: a Set-Cookie would make every
  // public page uncacheable for a CDN. The language menu stores the visitor's choice itself (NEXT_LOCALE),
  // and the proxy reads it for "/".
  localeCookie: false,
});

/** The language the visitor picked in the language menu; the proxy sends "/" there. */
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const LOCALE_LABELS: Record<Locale, string> = { es: "ES", en: "EN", pt: "PT", fr: "FR", de: "DE", uk: "UA", ru: "RU" };

/** Each language named in itself, for the language menu on phones. */
export const LOCALE_NAMES: Record<Locale, string> = {
  es: "Español",
  en: "English",
  pt: "Português",
  fr: "Français",
  de: "Deutsch",
  uk: "Українська",
  ru: "Русский",
};

export function localePrefix(locale: Locale): string {
  return locale === "uk" ? "/ua" : `/${locale}`;
}

export function localeFromPrefix(segment: string | undefined): Locale | undefined {
  if (segment === "ua") return "uk";
  return isLocale(segment) && segment !== "uk" ? segment : undefined;
}

/** The admin panel is translated into fewer languages than the site. */
export const ADMIN_LOCALES = ["uk", "ru", "en", "es"] as const satisfies readonly Locale[];
export type AdminLocale = (typeof ADMIN_LOCALES)[number];

export function isAdminLocale(value: string | undefined): value is AdminLocale {
  return (ADMIN_LOCALES as readonly string[]).includes(value ?? "");
}

export function asLocale(value: string): Locale {
  return isLocale(value) ? value : routing.defaultLocale;
}
