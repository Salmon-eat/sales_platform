"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";

import { LOCALE_LABELS, LOCALE_NAMES, LOCALES, type Locale, asLocale, localeFromPrefix } from "@/i18n/routing";
import { localizedPath, resolveSegments } from "@/lib/routes";
import { LOCALE_PATH_META } from "@/lib/seo";

/** The equivalent page an API-resolved page names in <head> (see localePathMeta). */
function alternateFromHead(locale: Locale): string | null {
  const meta = document.querySelector<HTMLMetaElement>(`meta[name="${LOCALE_PATH_META}${locale}"]`);
  return meta?.content || null;
}

/** Horizontal stripes from top to bottom: [colour, share of the height]. */
const STRIPED_FLAGS: Partial<Record<Locale, [string, number][]>> = {
  es: [["#c60b1e", 1], ["#ffc400", 2], ["#c60b1e", 1]],
  uk: [["#0057b7", 1], ["#ffd700", 1]],
  ru: [["#ffffff", 1], ["#0039a6", 1], ["#d52b1e", 1]],
};

function StripedFlag({ stripes }: { stripes: [string, number][] }) {
  const total = stripes.reduce((sum, [, share]) => sum + share, 0);
  let y = 0;
  return (
    <svg viewBox="0 0 30 20" preserveAspectRatio="none" className="locale-mark" aria-hidden>
      {stripes.map(([fill, share]) => {
        const height = (share / total) * 20;
        const rect = <rect key={y} y={y} width="30" height={height} fill={fill} />;
        y += height;
        return rect;
      })}
    </svg>
  );
}

/** A small flag drawn in SVG (emoji flags do not show on Windows); the code if a language has none. */
function LocaleMark({ locale }: { locale: Locale }) {
  const stripes = STRIPED_FLAGS[locale];
  if (stripes) return <StripedFlag stripes={stripes} />;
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
        <LocaleMark locale={current} />
        <span className="locale-switcher__current">{LOCALE_LABELS[current]}</span>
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
