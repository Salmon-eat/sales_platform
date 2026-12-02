"use client";

import { MapPin, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { track } from "@/lib/analytics";
import type { LocationRef, SuggestResponse } from "@/lib/types";

import { PlaceMenu, takesRadius } from "./PlaceMenu";
import { RecentSearches } from "./RecentSearches";
import { useSearchHint } from "./useSearchHint";

type Props = {
  /** section key -> localized path, e.g. { empleo: "/ua/robota", motor: "/ua/transport" } */
  sectionPaths: Record<string, string>;
  /** the section of the page the box is on: its own hint, and where a suggested town leads */
  sectionKey: string;
  /** the page's section and category without the town: a new search stays there */
  action: string;
  /** the page's other criteria (sort, radius, filters) that a new search keeps */
  keep?: [string, string][];
  /** the word searched for */
  initialQuery?: string;
  /** a category recognised from the word is shown in the box, so the query does not look lost; sent
   * back unchanged it is that category again, not a word to search for */
  categoryName?: string;
  initialPlace?: LocationRef | null;
};

const DEBOUNCE_MS = 150; // spec §7

/**
 * "What + where + Search" block of a list page (spec §11). Links use ?category=&location=; the list page
 * turns them into the canonical path (/robota/transport/vodii-ce/madrid) with a single 301.
 */
export function SearchBox({
  sectionPaths,
  sectionKey,
  action,
  keep = [],
  initialQuery = "",
  categoryName = "",
  initialPlace = null,
}: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const hint = useSearchHint(sectionKey);

  const [query, setQuery] = useState(initialQuery || categoryName);
  const [place, setPlace] = useState<LocationRef | null>(initialPlace);
  const [suggestions, setSuggestions] = useState<SuggestResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [cityMenu, setCityMenu] = useState(false);
  const box = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/v1/suggest?q=${encodeURIComponent(q)}&lang=${locale}`, { signal: controller.signal });
        if (res.ok) setSuggestions(await res.json());
      } catch {
        /* aborted */
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, locale]);

  useEffect(() => {
    function close(e: MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false);
        setCityMenu(false);
      }
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function go(path: string, entries: [string, string | null | undefined][]) {
    const qs = new URLSearchParams();
    for (const [k, v] of entries.sort(([a], [b]) => a.localeCompare(b))) if (v) qs.set(k, v);
    const search = qs.toString().replace(/%2C/gi, ",");
    setOpen(false);
    setCityMenu(false);
    router.push(search ? `${path}?${search}` : path);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const typed = query.trim();
    const word = typed === categoryName ? "" : typed;
    if (word) track("search", { props: { q: word.slice(0, 100), city: place?.slug ?? "" } });
    // the radius means "around this town": it goes with a town that takes one, and only with it
    const kept = keep.filter(([k]) => k !== "radius" || takesRadius(place));
    go(action, [...kept, ["q", word], ["location", place?.slug]]);
  }

  // an agency service (documents, training) is a page of its own, not a list of listings
  const isService = (sectionKey: string) => sectionKey === "servicios";
  const openCategory = (sectionKey: string, slug: string, location?: string | null) =>
    isService(sectionKey)
      ? go(`${sectionPaths.servicios}/${slug}`, [])
      : go(sectionPaths[sectionKey] ?? action, [["category", slug], ["location", location]]);

  const has = suggestions && (suggestions.professions.length || suggestions.places.length || suggestions.combos.length);

  return (
    <form ref={box} className="search-box" role="search" onSubmit={onSubmit}>
      <label className="search-box-field">
        <Search size={18} aria-hidden />
        <input
          name="q"
          type="search"
          value={query}
          autoComplete="off"
          // the examples vanish as soon as typing starts; the field keeps a name a screen reader can say
          placeholder={hint}
          aria-label={t("search.fieldLabel")}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
      </label>
      <button
        type="button"
        className="search-box-field search-box-where"
        onClick={() => setCityMenu((v) => !v)}
        aria-expanded={cityMenu}
        aria-label={t("search.where")}
      >
        <MapPin size={18} aria-hidden />
        <span>{place?.name ?? t("search.allPlaces")}</span>
      </button>
      <button type="submit" className="btn btn--primary search-box-submit">
        {t("search.submit")}
      </button>

      {/* an empty box shows what this visitor searched for before */}
      {open && query.trim().length < 2 && <RecentSearches onChoose={() => setOpen(false)} />}
      {open && has ? (
        <div className="suggest" role="listbox">
          {suggestions.combos.length > 0 && (
            <SuggestGroup title={t("search.suggestCombos")}>
              {suggestions.combos.map((c) => (
                <button
                  key={`${c.category.slug}-${c.place.slug}`}
                  type="button"
                  onClick={() => openCategory(c.category.section_key, c.category.slug, c.place.slug)}
                >
                  <span>
                    {c.category.name} · {c.place.name}
                  </span>
                  <small>{t("search.suggestCount", { count: c.count })}</small>
                </button>
              ))}
            </SuggestGroup>
          )}
          {suggestions.professions.length > 0 && (
            <SuggestGroup title={t("search.suggestProfessions")}>
              {suggestions.professions.map((p) => (
                <button
                  key={p.slug}
                  type="button"
                  onClick={() => openCategory(p.section_key, p.slug, place?.slug)}
                >
                  <span>{p.name}</span>
                  <small>{isService(p.section_key) ? t("services.catalogTitle") : t("search.suggestCount", { count: p.count })}</small>
                </button>
              ))}
            </SuggestGroup>
          )}
          {suggestions.places.length > 0 && (
            <SuggestGroup title={t("search.suggestPlaces")}>
              {suggestions.places.map((p) => (
                <button key={p.slug} type="button" onClick={() => go(action, [...keep, ["location", p.slug]])}>
                  <span>
                    {p.name}
                    {p.parent_name && <em> · {p.parent_name}</em>}
                  </span>
                  <small>{t("search.suggestCount", { count: p.count })}</small>
                </button>
              ))}
            </SuggestGroup>
          )}
          <button type="submit" className="suggest-all">
            {t("search.searchIn", { q: query.trim() })}
          </button>
        </div>
      ) : null}

      {cityMenu && (
        <PlaceMenu
          onPick={(chosen) => {
            setPlace(chosen);
            setCityMenu(false);
          }}
        />
      )}
    </form>
  );
}

function SuggestGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="suggest-group">
      <div className="suggest-title">{title}</div>
      {children}
    </div>
  );
}
