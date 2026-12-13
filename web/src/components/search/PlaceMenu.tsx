"use client";

import { PopupTop } from "@/components/PopupTop";
import { LocateFixed } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";

import { askNearMe, nearMeOffered } from "@/lib/near-me";
import type { LocationRef, PlaceCount, PlacesWithAds } from "@/lib/types";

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

/** Whose places to list: the page's section and category (both optional = every ad). */
export type PlaceScope = { section?: string | null; category?: string | null };

const withAdsCache = new Map<string, Promise<PlacesWithAds | null>>();

/** Every place with an ad of the scope, fetched once per page and language. */
function placesWithAds(locale: string, scope: PlaceScope): Promise<PlacesWithAds | null> {
  const query = new URLSearchParams({ lang: locale });
  if (scope.section) query.set("section", scope.section);
  if (scope.category) query.set("category", scope.category);
  const key = query.toString();
  let found = withAdsCache.get(key);
  if (!found) {
    found = fetch(`/v1/locations/with-ads?${key}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((places: PlacesWithAds | null) => {
        // a failure is not kept: the next opening of the menu asks again
        if (places === null) withAdsCache.delete(key);
        return places;
      });
    withAdsCache.set(key, found);
  }
  return found;
}

/** each group shows its busiest places; "show all" or typing a name opens the rest */
const FIRST = 8;
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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
  /** a search's menu lists the places that have ads for it; without it (the posting form) the
   * biggest towns, since an ad may be posted anywhere */
  scope?: PlaceScope;
  /** closes the menu when "near me" is chosen instead of a place */
  onClose?: () => void;
};

/**
 * The "where" menu of both search boxes: a postal code field, the whole of Spain, the popular towns.
 *
 * A postal code is only a way to find a municipality: the search then filters by that town like by any
 * other, so the query, section, sort and radius stay as they are. A code of one town picks it at once;
 * a code shared by several towns lists them and the visitor chooses, the site never picks one for them.
 */
export function PlaceMenu({ onPick, anywhere = true, scope, onClose }: Props) {
  const t = useTranslations("search");
  const locale = useLocale();
  const [cities, setCities] = useState<LocationRef[]>([]);
  const [withAds, setWithAds] = useState<PlacesWithAds | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  // offered only where the results can run it (a list page), checked once the menu opens
  const [nearMe] = useState(() => Boolean(scope) && nearMeOffered());
  const scopeSection = scope?.section ?? null;
  const scopeCategory = scope?.category ?? null;
  const [code, setCode] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" });
  const id = useId();

  useEffect(() => {
    let live = true;
    if (scope) {
      // a retry keeps its button (and the keyboard focus on it) until the answer comes
      setBusy(true);
      placesWithAds(locale, { section: scopeSection, category: scopeCategory }).then((found) => {
        if (!live) return;
        setWithAds(found);
        setFailed(found === null);
        setBusy(false);
      });
    }
    else popularPlaces(locale).then((list) => live && setCities(list));
    return () => {
      live = false;
    };
    // the scope is compared by its values; a parent passes a fresh object on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, scopeSection, scopeCategory, tries]);

  const groups = useMemo(() => {
    if (!withAds) return [];
    const wanted = fold(name.trim());
    const keep = (list: PlaceCount[]) =>
      wanted ? list.filter((p) => fold(p.name).startsWith(wanted) || fold(p.name).includes(` ${wanted}`)) : list;
    return [
      { key: "provinces", title: t("placeGroups.provinces"), places: keep(withAds.provinces) },
      { key: "towns", title: t("placeGroups.towns"), places: keep(withAds.towns) },
      { key: "villages", title: t("placeGroups.villages"), places: keep(withAds.villages) },
    ].filter((g) => g.places.length > 0);
  }, [withAds, name, t]);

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
      <PopupTop onClose={onClose} />
      {nearMe && (
        <button
          type="button"
          className="place-near-me"
          onClick={() => {
            onClose?.();
            askNearMe();
          }}
        >
          <LocateFixed size={18} aria-hidden />
          <span>
            {t("near.start")}
            <small>{t("near.menuHint")}</small>
          </span>
        </button>
      )}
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
      {scope ? (
        <>
          <div className="suggest-group place-name">
            <input
              type="search"
              className="place-postal__input place-name__input"
              value={name}
              placeholder={t("placeName")}
              aria-label={t("placeName")}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
            {anywhere && (
              <button type="button" onClick={() => onPick(null)}>
                <span>{t("allPlaces")}</span>
                {withAds && <small className="facet-count">{withAds.spain_wide + withAds.provinces.reduce((n, p) => n + p.count, 0)}</small>}
              </button>
            )}
          </div>
          {withAds === null && !failed && <p className="muted place-name__wait">{t("placesLoading")}</p>}
          {failed && (
            <button type="button" className="place-more" disabled={busy} aria-busy={busy} onClick={() => setTries((n) => n + 1)}>
              <span>{t("placesFailed")}</span>
            </button>
          )}
          {withAds && groups.length === 0 && <p className="muted place-name__wait">{t("placesNone")}</p>}
          {groups.map((group) => {
            const all = opened.has(group.key) || name.trim().length > 0;
            const shown = all ? group.places : group.places.slice(0, FIRST);
            return (
              <div key={group.key} className="suggest-group">
                <div className="suggest-title">
                  {group.title} <span className="facet-count">{group.places.length}</span>
                </div>
                {shown.map((place) => (
                  <button key={place.slug} type="button" onClick={() => onPick(place)}>
                    <span>
                      {place.name}
                      {place.province && <em> · {place.province}</em>}
                    </span>
                    <small className="facet-count">{place.count}</small>
                  </button>
                ))}
                {!all && group.places.length > FIRST && (
                  <button type="button" className="place-more" onClick={() => setOpened((s) => new Set(s).add(group.key))}>
                    <span>{t("placesMore", { count: group.places.length })}</span>
                  </button>
                )}
              </div>
            );
          })}
        </>
      ) : (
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
      )}
    </div>
  );
}
