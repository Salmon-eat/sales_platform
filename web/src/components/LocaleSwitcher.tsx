"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";

import { LOCALE_LABELS, LOCALE_NAMES, LOCALES, type Locale, asLocale, localeFromPrefix } from "@/i18n/routing";
import { localizedPath, resolveSegments } from "@/lib/routes";

/** The equivalent page from the hreflang alternates rendered in <head> (API-resolved pages). */
function alternateFromHead(locale: Locale): string | null {
  const link = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${locale}"]`);
  if (!link) return null;
  try {
    return new URL(link.href).pathname;
  } catch {
    return null;
  }
}

/** Flags only where a flag names the language well; Ukrainian and Russian are shown by their code. */
function LocaleMark({ locale }: { locale: Locale }) {
  if (locale === "es") {
    return (
      <svg viewBox="0 0 30 20" className="locale-mark" aria-hidden>
        <rect width="30" height="20" fill="#c60b1e" />
        <rect y="5" width="30" height="10" fill="#ffc400" />
      </svg>
    );
  }
  if (locale === "en") {
    return (
      <svg viewBox="0 0 60 40" className="locale-mark" aria-hidden>
        <rect width="60" height="40" fill="#012169" />
        <path d="M0 0L60 40M60 0L0 40" stroke="#fff" strokeWidth="8" />
        <path d="M0 0L60 40M60 0L0 40" stroke="#c8102e" strokeWidth="3" />
        <path d="M30 0v40M0 20h60" stroke="#fff" strokeWidth="12" />
        <path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="7" />
      </svg>
    );
  }
  return (
    <span className="locale-mark locale-mark--code" aria-hidden>
      {LOCALE_LABELS[locale]}
    </span>
  );
}

/** Leads to the equivalent page in another language (resolved by entity, not by swapping the prefix)
 * and keeps query filters. A page without a translation leads to the home page of that language. */
export function LocaleSwitcher() {
  const t = useTranslations("header");
  const current = asLocale(useLocale());
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams().toString();
  const query = search ? `?${search}` : "";
  // phones show one "ES ⌄" button that opens the list; wider screens show the list itself (CSS)
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: globalThis.MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const [, prefix, ...segments] = pathname.split("/");
  const resolved = localeFromPrefix(prefix) ? resolveSegments(current, segments.map(decodeURIComponent)) : null;
  const route = resolved?.route ?? { type: "home" as const };

  function onClick(event: MouseEvent<HTMLAnchorElement>, locale: Locale) {
    setOpen(false);
    document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; samesite=lax`;
    if (resolved || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const alternate = alternateFromHead(locale);
    if (!alternate) return;
    event.preventDefault();
    router.push(`${alternate}${query}`);
  }

  return (
    <div ref={box} className={open ? "locale-switcher locale-switcher--open" : "locale-switcher"}>
      <button
        type="button"
        className="locale-switcher__toggle"
        aria-expanded={open}
        aria-label={`${t("language")}: ${LOCALE_NAMES[current]}`}
        onClick={() => setOpen((value) => !value)}
      >
        {LOCALE_LABELS[current]}
        <ChevronDown size={14} aria-hidden />
      </button>
      <nav className="locale-switcher__list" aria-label={t("language")}>
        {LOCALES.map((locale) => (
          <Link
            key={locale}
            href={`${localizedPath(locale, route)}${resolved ? query : ""}`}
            hrefLang={locale}
            lang={locale}
            aria-current={locale === current ? "true" : undefined}
            onClick={(event) => onClick(event, locale)}
          >
            <LocaleMark locale={locale} />
            <span className="locale-switcher__code">{LOCALE_LABELS[locale]}</span>
            <span className="locale-switcher__name">{LOCALE_NAMES[locale]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
