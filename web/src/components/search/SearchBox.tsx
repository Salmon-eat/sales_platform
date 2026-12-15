"use client";

import { PopupTop } from "@/components/PopupTop";
import { ChevronDown, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { track } from "@/lib/analytics";
import { iconByName } from "@/lib/category-icons";
import { formatFilterNumber } from "@/lib/listing-format";
import { describeRange } from "@/lib/range-value";
import type { LocationRef } from "@/lib/types";
import { usePendingRouter } from "@/lib/use-pending-router";
import { useSuggest } from "@/lib/use-suggest";

import { ChoiceMenu } from "./ChoiceMenu";
import { openFilters } from "./FiltersSheet";
import { PlaceMenu, takesRadius } from "./PlaceMenu";
import { RangeMenu } from "./RangeMenu";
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
  /** a section's own drop-downs after "where" (kind of home, operation, price); each sends its param */
  selects?: SearchSelect[];
  /** the labelled look of a section head: a caption over each field and the section's own button */
  panel?: SearchPanelWords;
  /** the page's category (slug): the "where" menu lists the places that have its ads */
  placeCategory?: string | null;
};

/** One field of the search panel after "where": a drop-down ("category" is turned into the path by the
 * list page), or a "from – to" range ("500 – 1 500 €"). */
export type SearchSelect = {
  param: string;
  label: string;
  /** a lucide name (lib/category-icons.ts) */
  icon: string;
  /** the first option, meaning "any" */
  anyLabel: string;
  value?: string | null;
} & (
  | { type: "choice"; options: { value: string; label: string }[] }
  | { type: "range"; words: { from: string; upTo: string }; unit: string }
);

/** whatHint replaces the section's examples in the text field when a page searches something narrower */
export type SearchPanelWords = { what: string; whatHint?: string; where: string; whereHint: string; submit: string; advanced?: string };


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
  selects = [],
  panel,
  placeCategory = null,
}: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const router = usePendingRouter();
  const sectionHint = useSearchHint(sectionKey);
  const hint = panel?.whatHint ?? sectionHint;

  const [query, setQuery] = useState(initialQuery || categoryName);
  const [place, setPlace] = useState<LocationRef | null>(initialPlace);
  const suggestions = useSuggest(query, locale);
  const [open, setOpen] = useState(false);
  const [cityMenu, setCityMenu] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(selects.map((s) => [s.param, s.value ?? ""])),
  );
  const box = useRef<HTMLFormElement>(null);
  const whatField = useRef<HTMLLabelElement>(null);
  // the suggestions open right under the text field, over the rest of the form: on a phone the panel
  // folds into rows (place, category, the button), and under all of them they sat behind the keyboard
  const [belowField, setBelowField] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const form = box.current?.getBoundingClientRect();
      const field = whatField.current?.getBoundingClientRect();
      if (form && field) setBelowField(Math.round(field.bottom - form.top + 6));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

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
    router.push(search ? `${path}?${search}` : path, { list: true });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const typed = query.trim();
    const word = typed === categoryName ? "" : typed;
    if (word) track("search", { props: { q: word.slice(0, 100), city: place?.slug ?? "" } });
    go(action, [...criteria(place), ["q", word], ["location", place?.slug]]);
  }

  /** what a new search keeps: the page's other criteria and the drop-downs as they are now */
  function criteria(town: LocationRef | null): [string, string][] {
    // the radius means "around this town": it goes with a town that takes one, and only with it
    const kept = keep.filter(([k]) => (k !== "radius" || takesRadius(town)) && !(k in chosen));
    return [...kept, ...Object.entries(chosen)];
  }

  // an agency service (documents, training) is a page of its own, not a list of listings
  const isService = (sectionKey: string) => sectionKey === "servicios";
  const openCategory = (sectionKey: string, slug: string, location?: string | null) =>
    isService(sectionKey)
      ? go(`${sectionPaths.servicios}/${slug}`, [])
      : go(sectionPaths[sectionKey] ?? action, [["category", slug], ["location", location]]);

  const has = suggestions && (suggestions.professions.length || suggestions.places.length || suggestions.combos.length);

  return (
    <form
      ref={box}
      className={panel ? "search-box search-box--panel" : "search-box"}
      role="search"
      onSubmit={onSubmit}
      style={belowField === null ? undefined : ({ "--below-field": `${belowField}px` } as CSSProperties)}
    >
      <label ref={whatField} className="search-box-field">
        <Search size={18} aria-hidden />
        {panel && <span className="search-box-caption">{panel.what}</span>}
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
        {panel && <span className="search-box-caption">{panel.where}</span>}
        <span className={place || !panel ? undefined : "search-box-hint"}>
          {place?.name ?? (panel ? panel.whereHint : t("search.allPlaces"))}
        </span>
        {panel && <ChevronDown size={16} className="search-box-chevron" aria-hidden />}
      </button>
      {selects.map((select) => {
        const Icon = iconByName(select.icon);
        const value = chosen[select.param] ?? "";
        if (select.type === "range") {
          return (
            <RangeMenu
              key={select.param}
              className="search-box-field search-box-select"
              label={select.label}
              value={value}
              words={select.words}
              onChange={(next) => setChosen((c) => ({ ...c, [select.param]: next }))}
              trigger={
                <>
                  <Icon size={18} aria-hidden />
                  <span className="search-box-caption">{select.label}</span>
                  <span className="search-box-value">{describeRange(value, {
                      format: (n) => `${formatFilterNumber(select.param, n, locale)} ${select.unit}`,
                      fromValue: (v) => t("search.rangeFromValue", { value: v }),
                      toValue: (v) => t("search.rangeToValue", { value: v }),
                    }) ?? select.anyLabel}</span>
                  <ChevronDown size={16} className="search-box-chevron" aria-hidden />
                </>
              }
            />
          );
        }
        const options = [{ value: "", label: select.anyLabel }, ...select.options, ...pickedTogether(select, value)];
        return (
          <ChoiceMenu
            key={select.param}
            className="search-box-field search-box-select"
            label={select.label}
            value={value}
            options={options}
            onChange={(next) => setChosen((c) => ({ ...c, [select.param]: next }))}
            trigger={
              <>
                <Icon size={18} aria-hidden />
                <span className="search-box-caption">{select.label}</span>
                <span className="search-box-value">{options.find((o) => o.value === value)?.label ?? select.anyLabel}</span>
                <ChevronDown size={16} className="search-box-chevron" aria-hidden />
              </>
            }
          />
        );
      })}
      <button type="submit" className="btn btn--primary search-box-submit">
        {panel ? (
          <>
            <Search size={18} aria-hidden />
            {panel.submit}
          </>
        ) : (
          t("search.submit")
        )}
      </button>
      {panel?.advanced && (
        <button type="button" className="search-box-advanced" onClick={openFilters}>
          <SlidersHorizontal size={15} aria-hidden />
          {panel.advanced}
        </button>
      )}

      {/* an empty box shows what this visitor searched for before */}
      {open && query.trim().length < 2 && <RecentSearches onChoose={() => setOpen(false)} />}
      {open && has ? (
        <div className="suggest" role="listbox">
          <PopupTop onClose={() => setOpen(false)} />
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
                <button key={p.slug} type="button" onClick={() => go(action, [...criteria(p), ["location", p.slug]])}>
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
          scope={{ section: sectionKey, category: placeCategory }}
          onClose={() => setCityMenu(false)}
          onPick={(chosen) => {
            setPlace(chosen);
            setCityMenu(false);
          }}
        />
      )}
    </form>
  );
}

/** several values picked in the filters (licence classes "c,ce") are shown as one choice, so the
 * drop-down does not read "any" while they still apply; "any" resets them */
function pickedTogether(select: Extract<SearchSelect, { type: "choice" }>, value: string): { value: string; label: string }[] {
  const picked = value.split(",").filter(Boolean);
  if (picked.length < 2) return [];
  const label = (v: string) => select.options.find((o) => o.value === v)?.label ?? v;
  return [{ value, label: picked.map(label).join(", ") }];
}

function SuggestGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="suggest-group">
      <div className="suggest-title">{title}</div>
      {children}
    </div>
  );
}
