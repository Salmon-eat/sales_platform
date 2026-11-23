"use client";

import { MapPin, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";

import { announceHeroSection } from "@/components/home/heroEvents";
import { RecentSearches } from "@/components/search/RecentSearches";
import { asLocale } from "@/i18n/routing";
import { track } from "@/lib/analytics";
import { localizedPath, prefixed } from "@/lib/routes";
import { RADII_KM } from "@/lib/search-url";
import type { HomeSection, LocationRef, SuggestWord } from "@/lib/types";

type Props = {
  sections: HomeSection[];
  /** what was searched for: on the results page the box shows it back, on the home page it is empty */
  initialQuery?: string;
  initialCity?: string | null;
  initialRadius?: string | null;
};

/** The API applies a radius only around a municipality, so only then is the choice offered. */
const takesRadius = (place: LocationRef | null) => place?.level === "municipio";

/** The one search of the whole site: what, in which section, where. */
export function AdSearch({ sections, initialQuery = "", initialCity = null, initialRadius = null }: Props) {
  const t = useTranslations("home");
  const ts = useTranslations("search");
  const locale = asLocale(useLocale());
  const router = useRouter();
  const [section, setSection] = useState("");
  const [place, setPlace] = useState<LocationRef | null>(null);
  const [radius, setRadius] = useState(initialRadius ?? "");
  const [cities, setCities] = useState<LocationRef[]>([]);
  const [cityMenu, setCityMenu] = useState(false);
  const box = useRef<HTMLFormElement>(null);

  // what is being typed, and the autocomplete suggestions for it
  const [query, setQuery] = useState(initialQuery);
  const [words, setWords] = useState<SuggestWord[]>([]);
  const [wordMenu, setWordMenu] = useState(false);
  const [active, setActive] = useState(-1);

  // going back, or landing on another results page, must not leave the previous word in the box
  useEffect(() => setQuery(initialQuery), [initialQuery]);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setWords([]);
      return;
    }
    // don't send a request on every keystroke; wait until the typing pauses
    const timer = setTimeout(() => {
      fetch(`/v1/suggest?lang=${locale}&q=${encodeURIComponent(text)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { words?: SuggestWord[] } | null) => {
          setWords(data?.words ?? []);
          setActive(-1);
        })
        .catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, locale]);

  useEffect(() => {
    fetch(`/v1/locations/popular?lang=${locale}&limit=30`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: LocationRef[]) => {
        setCities(list);
        // the town that was searched for keeps its name in the button, not just in the address
        if (initialCity) setPlace(list.find((item) => item.slug === initialCity) ?? null);
      })
      .catch(() => undefined);
  }, [locale, initialCity]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      // check the event path from the click: a row that removed itself from the menu (a forgotten
      // search) is no longer inside the box, but the click still happened inside it
      if (box.current && !event.composedPath().includes(box.current)) {
        setCityMenu(false);
        setWordMenu(false);
      }
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  /** A chosen suggestion goes straight to the section/category it belongs to: that is what the count
   * under it refers to.
   *
   * The word is passed in the URL. Without it the page fills the box with the category name instead,
   * so a visitor who typed "car" would land on a page titled "Авто" (Cars) and lose their query.
   */
  function pick(word: SuggestWord) {
    setQuery(word.text);
    setWordMenu(false);
    track("search", { props: { q: word.text.slice(0, 100), picked: word.category } });
    const where = prefixed(locale, `${word.section_slug}/${word.category_slug}`);
    router.push(`${where}?q=${encodeURIComponent(word.text)}`);
  }

  function onKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (!wordMenu || words.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // -1 means "what I typed myself", and the list wraps around through it
      setActive((i) => {
        const next = i + step;
        if (next < -1) return words.length - 1;
        if (next >= words.length) return -1;
        return next;
      });
    } else if (event.key === "Enter" && active >= 0 && active < words.length) {
      event.preventDefault();
      pick(words[active]);
    } else if (event.key === "Escape") {
      setWordMenu(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWordMenu(false);
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    if (query) track("search", { props: { q: query.slice(0, 100), city: place?.slug ?? "" } });
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (place) params.set("location", place.slug);
    if (radius && takesRadius(place)) params.set("radius", radius);
    // a chosen section goes to that section's page; otherwise the search across everything
    const target = section ? prefixed(locale, section) : localizedPath(locale, { type: "search" });
    router.push(`${target}${params.size ? `?${params}` : ""}`);
  }

  return (
    <form ref={box} className="ad-search" role="search" onSubmit={submit}>
      <label className="ad-search__field">
        <Search size={18} aria-hidden />
        <input
          name="q"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setWordMenu(true);
            setCityMenu(false);
          }}
          onFocus={() => setWordMenu(true)}
          onKeyDown={onKeys}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          aria-expanded={wordMenu && words.length > 0}
          role="combobox"
          aria-controls="search-suggestions"
        />
      </label>
      <label className="ad-search__field ad-search__section">
        <select
          value={section}
          onChange={(e) => {
            setSection(e.target.value);
            announceHeroSection(sections.find((s) => s.slug === e.target.value)?.key ?? null);
          }}
          aria-label={t("allSectionsOption")}
        >
          <option value="">{t("allSectionsOption")}</option>
          {sections.map((s) => (
            <option key={s.key} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="ad-search__field ad-search__where">
        <button
          type="button"
          className="ad-search__city"
          onClick={() => setCityMenu((open) => !open)}
          aria-expanded={cityMenu}
        >
          <MapPin size={18} aria-hidden />
          <span>{place?.name ?? ts("allPlaces")}</span>
        </button>
        {takesRadius(place) && (
          <select
            className="ad-search__radius"
            value={radius}
            onChange={(e) => setRadius(e.target.value)}
            aria-label={ts("radius")}
          >
            <option value="">{t("radiusCityOnly")}</option>
            {RADII_KM.map((km) => (
              <option key={km} value={String(km)}>
                +{ts("radiusValue", { km })}
              </option>
            ))}
          </select>
        )}
      </div>
      <button type="submit" className="btn btn--primary ad-search__submit">
        {t("searchButton")}
      </button>

      {/* an empty box shows what this visitor searched for before */}
      {wordMenu && query.trim().length < 2 && (
        <RecentSearches className="suggest suggest--words" onChoose={() => setWordMenu(false)} />
      )}
      {wordMenu && words.length > 0 && (
        <div className="suggest suggest--words" id="search-suggestions" role="listbox">
          <div className="suggest-group">
            <div className="suggest-title">{ts("suggestTitle")}</div>
            {words.map((word, i) => {
              // the part already typed stays plain, the rest is the suggested completion
              const typed = word.text.toLowerCase().startsWith(query.trim().toLowerCase())
                ? query.trim().length
                : 0;
              return (
                <button
                  key={`${word.text}-${word.category_slug}`}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? "suggest-word suggest-word--active" : "suggest-word"}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(word)}
                >
                  <span className="suggest-word__text">
                    {/* one line: the part already typed in bold, the rest of the word after it */}
                    <span className="suggest-word__word">
                      {typed > 0 && <b>{word.text.slice(0, typed)}</b>}
                      {word.text.slice(typed)}
                    </span>
                    <small>
                      {word.section} / {word.category}
                    </small>
                  </span>
                  <span className="facet-count">{word.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {cityMenu && (
        <div className="suggest suggest--cities">
          <div className="suggest-group">
            <div className="suggest-title">{ts("places")}</div>
            <button
              type="button"
              onClick={() => {
                setPlace(null);
                setCityMenu(false);
              }}
            >
              <span>{ts("allPlaces")}</span>
            </button>
            {cities.map((city) => (
              <button
                key={city.slug}
                type="button"
                onClick={() => {
                  setPlace(city);
                  setCityMenu(false);
                }}
              >
                <span>{city.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
