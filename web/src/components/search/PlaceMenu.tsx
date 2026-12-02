"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import type { LocationRef } from "@/lib/types";

/** A municipality found by a postal code; the province tells apart towns that share a code. */
type PostalPlace = LocationRef & { province: string | null };

type Lookup =
  | { state: "idle" }
  | { state: "loading"; code: string }
  | { state: "found"; code: string; places: PostalPlace[] }
  | { state: "failed"; code: string };

const POSTAL_LENGTH = 5;

/** The API applies a radius only around a municipality, so only then is the choice offered. */
export const takesRadius = (place: LocationRef | null) => place?.level === "municipio";

/** Typing, pasting "28 001" or autofill: only digits are kept, as text, so 08001 keeps its zero. */
export const postalDigits = (value: string) => value.replace(/\D/g, "").slice(0, POSTAL_LENGTH);

const popularCache = new Map<string, Promise<LocationRef[]>>();

/** The biggest towns, fetched once per language for every search box on the page. */
function popularPlaces(locale: string): Promise<LocationRef[]> {
  let list = popularCache.get(locale);
  if (!list) {
    list = fetch(`/v1/locations/popular?lang=${locale}&limit=30`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []);
    popularCache.set(locale, list);
  }
  return list;
}

/** The town a results page was opened with. It may be any of the ~8 100 municipalities (a postal code
 * leads to small ones too), not only one of the popular list, so it is asked for by its slug. */
export function useInitialPlace(slug: string | null): LocationRef | null {
  const locale = useLocale();
  const [place, setPlace] = useState<LocationRef | null>(null);
  useEffect(() => {
    if (!slug) {
      setPlace(null);
      return;
    }
    let live = true;
    fetch(`/v1/locations/${encodeURIComponent(slug)}?lang=${locale}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((found: LocationRef | null) => live && setPlace(found && { level: found.level, slug: found.slug, name: found.name }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug, locale]);
  return place;
}

type Status = { text: string; error: boolean } | null;

/** The line under the postal code field: what to type, or what the code turned out to be. */
function statusOf(code: string, lookup: Lookup, t: ReturnType<typeof useTranslations<"search">>): Status {
  if (lookup.state === "failed") return { text: t("postalError"), error: true };
  if (lookup.state === "found")
    return lookup.places.length === 0
      ? { text: t("postalUnknown", { code: lookup.code }), error: true }
      : { text: t("postalSeveral", { code: lookup.code }), error: false };
  if (code.length === 0) return { text: t("postalHint"), error: false };
  if (code.length < POSTAL_LENGTH) return { text: t("postalIncomplete"), error: false };
  return null;
}

type Props = {
  /** a town, or null for the whole of Spain */
  onPick: (place: LocationRef | null) => void;
  /** offer "All of Spain": a search may cover everything, an ad is always somewhere */
  anywhere?: boolean;
};

/**
 * The "where" menu of both search boxes: a postal code field, the whole of Spain, the popular towns.
 *
 * A postal code is only a way to find a municipality: the search then filters by that town like by any
 * other, so the query, section, sort and radius stay as they are. A code of one town picks it at once;
 * a code shared by several towns lists them and the visitor chooses, the site never picks one for them.
 */
export function PlaceMenu({ onPick, anywhere = true }: Props) {
  const t = useTranslations("search");
  const locale = useLocale();
  const [cities, setCities] = useState<LocationRef[]>([]);
  const [code, setCode] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" });
  const id = useId();

  useEffect(() => {
    let live = true;
    popularPlaces(locale).then((list) => live && setCities(list));
    return () => {
      live = false;
    };
  }, [locale]);

  useEffect(() => {
    if (code.length !== POSTAL_LENGTH) {
      setLookup({ state: "idle" });
      return;
    }
    const controller = new AbortController();
    setLookup({ state: "loading", code });
    fetch(`/v1/locations/postal/${code}?lang=${locale}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<PostalPlace[]>;
      })
      .then((places) => {
        if (places.length === 1) onPick(places[0]);
        else setLookup({ state: "found", code, places });
      })
      .catch(() => !controller.signal.aborted && setLookup({ state: "failed", code }));
    return () => controller.abort();
    // onPick is a fresh closure on every render of the parent; the lookup depends on the code only
  }, [code, locale]);

  const status = statusOf(code, lookup, t);

  return (
    <div className="suggest suggest--cities">
      <div className="suggest-group place-postal">
        <label className="suggest-title" htmlFor={`${id}-code`}>
          {t("postalLabel")}
        </label>
        <input
          id={`${id}-code`}
          className="place-postal__input"
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          pattern="[0-9]{5}"
          // one spare character: a pasted "28 001" is cut by the browser before the space is dropped
          maxLength={POSTAL_LENGTH + 1}
          placeholder="28001"
          value={code}
          aria-invalid={status?.error || undefined}
          aria-describedby={`${id}-status`}
          onChange={(e) => setCode(postalDigits(e.target.value))}
          onKeyDown={(e) => {
            // Enter in this field is about the code, not a search with the town still unchosen
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <p
          id={`${id}-status`}
          className={status?.error ? "place-postal__status place-postal__status--error" : "place-postal__status"}
          role="status"
        >
          {status?.text}
        </p>
        {lookup.state === "found" &&
          lookup.places.map((place) => (
            <button key={place.slug} type="button" className="place-postal__option" onClick={() => onPick(place)}>
              <span>
                {place.name}
                {place.province && <em> · {place.province}</em>}
              </span>
            </button>
          ))}
      </div>
      <div className="suggest-group">
        <div className="suggest-title">{t("places")}</div>
        {anywhere && (
          <button type="button" onClick={() => onPick(null)}>
            <span>{t("allPlaces")}</span>
          </button>
        )}
        {cities.map((city) => (
          <button key={city.slug} type="button" onClick={() => onPick(city)}>
            <span>{city.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
