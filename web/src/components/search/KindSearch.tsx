"use client";

import Link from "next/link";
import { Search, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { type KindIndex, shownKinds } from "@/lib/kind-search";

/** the keys the typed words keep; null while nothing is typed */
const Shown = createContext<Set<string> | null>(null);

/**
 * The quick filter over a page's kinds: a field above the tiles, and the tiles and catalogue lines that
 * do not match hidden while something is typed (lib/kind-search decides what matches). Nothing matching
 * offers the same words as a search of the ads.
 */
export function KindSearch({
  index,
  children,
}: {
  index: KindIndex;
  children: ReactNode;
}) {
  const t = useTranslations("search");
  const [query, setQuery] = useState("");
  const shown = useMemo(() => shownKinds(index, query), [index, query]);
  const pathname = usePathname();
  const params = useSearchParams();
  const searchAll = () => {
    const next = new URLSearchParams(params.toString());
    next.set("q", query.trim());
    next.delete("page");
    return `${pathname}?${next}`;
  };

  return (
    <Shown.Provider value={shown}>
      <div className="kind-search">
        <Search size={16} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("kindFind")}
          aria-label={t("kindFind")}
          enterKeyHint="search"
        />
        {query && (
          <button
            type="button"
            className="kind-search__clear"
            onClick={() => setQuery("")}
            aria-label={t("close")}
          >
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
      {children}
      {shown?.size === 0 && (
        <p className="kind-search__none">
          {t("kindNone")}{" "}
          <Link href={searchAll()}>
            {t("kindSearchAll", { q: query.trim() })}
          </Link>
        </p>
      )}
    </Shown.Provider>
  );
}

/** A tile or a catalogue line: drawn only while the typed words keep it. */
export function KindShown({
  kindKey,
  children,
}: {
  kindKey: string;
  children: ReactNode;
}) {
  const shown = useContext(Shown);
  return shown && !shown.has(kindKey) ? null : children;
}

/** A family of the catalogue: gone while none of its kinds matches. */
export function KindGroupShown({
  kindKeys,
  children,
}: {
  kindKeys: string[];
  children: ReactNode;
}) {
  const shown = useContext(Shown);
  return shown && !kindKeys.some((k) => shown.has(k)) ? null : children;
}

/** The folded catalogue: opens by itself while a filter is typed, so the matching lines are in view. */
export function KindDetails({
  className,
  summary,
  children,
}: {
  className: string;
  summary: string;
  children: ReactNode;
}) {
  const shown = useContext(Shown);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (shown && details.current) details.current.open = true;
  }, [shown]);
  return (
    <details ref={details} className={className}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
