"use client";

import { Crosshair, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AdRow } from "@/components/home/AdRow";
import { adPrice } from "@/components/home/card-basics";
import { ListingCard } from "@/components/home/ListingCard";
import { LazyMap } from "@/components/map/LazyMap";
import { inSpain, type MapPoint, SPAIN_CENTRE } from "@/components/map/map-types";
import type { Locale } from "@/i18n/routing";
import { LIST_ITEMS_MARK } from "@/lib/navigation-pending";
import { allowedRadius, listenForNearMe, NEAR_RADII_M, offeredRadius, typedRadius } from "@/lib/near-me";
import { prefixed } from "@/lib/routes";
import type { Pairs } from "@/lib/search-url";
import type { SearchResponse } from "@/lib/types";

type Card = SearchResponse["items"][number];

type Radius = number;
const PER_PAGE = 50;
// a town's radius and the sort mean nothing around one's own spot; the place is the spot itself
const NOT_SENT = new Set(["radius", "sort", "page", "location"]);

type Props = {
  locale: Locale;
  sectionKey: string;
  /** the page's category (a sector or a profession), searched inside */
  category: string | null;
  /** the same category in every language: what "the same page" means after a language switch */
  categoryKey: string | null;
  /** the page's other filters, searched with the spot */
  pairs: Pairs;
  jobs: boolean;
  /** the list's own look (SECTION_UI.cardLook) */
  listClass: string;
  /** list pages only; the home page's catalog stays as it is */
  enabled: boolean;
  /** the usual list, shown until the visitor asks for "near me" and again after leaving it */
  children: ReactNode;
};

/** Kept for this browser tab only (sessionStorage): another language of the same page, a reload or
 * "back" opens "near me" where the visitor left it. Never sent anywhere; gone with the tab. */
const KEEP_KEY = "bazarcito:near-me";
type Kept = { page: string; spot: MapPoint; radius: Radius };

function readKept(page: string): Kept | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEEP_KEY) ?? "null") as Kept | null;
    return kept?.page === page && inSpain(kept.spot) && allowedRadius(kept.radius) ? kept : null;
  } catch {
    return null;
  }
}

function writeKept(kept: Kept | null) {
  try {
    if (kept) sessionStorage.setItem(KEEP_KEY, JSON.stringify(kept));
    else sessionStorage.removeItem(KEEP_KEY);
  } catch {
    /* storage blocked: nothing is kept */
  }
}

type Status = "idle" | "locating" | "denied" | "failed" | "loading" | "ready" | "error";

/**
 * "Near me" on a list page: the visitor's own spot (the browser's location, or a tap on the map) and
 * the page's ads within a few hundred metres, nearest first, with a map. The spot never enters the
 * address, the history or a stored search: it lives in this component and goes out only in the body
 * of the search request. Only ads whose author pinned their place on purpose are found.
 */
export function NearMe({ locale, sectionKey, category, categoryKey, pairs, jobs, listClass, enabled, children }: Props) {
  const t = useTranslations("search.near");
  const tListing = useTranslations("listing");
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [spot, setSpot] = useState<MapPoint | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [radius, setRadius] = useState<Radius>(600);
  // the distance the visitor types, as typed until it is taken
  const [own, setOwn] = useState("");
  // a typed radius in the field as the language writes it ("7,5"); an offered one leaves the field empty
  const ownText = useCallback(
    (r: Radius) => (offeredRadius(r) ? "" : (r / 1000).toLocaleString(locale, { maximumFractionDigits: 1, useGrouping: false })),
    [locale],
  );
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [picking, setPicking] = useState(false);
  const [outside, setOutside] = useState(false);
  // each request for the location gets a number; leaving "near me" moves it on, so a late answer
  // from the browser is dropped instead of starting a search nobody asked for any more
  const attempt = useRef(0);
  const panel = useRef<HTMLDivElement>(null);

  const locate = useCallback(() => {
    setActive(true);
    setPicking(false);
    if (!("geolocation" in navigator)) {
      setStatus("failed");
      return;
    }
    setStatus("locating");
    const mine = ++attempt.current;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (mine !== attempt.current) return;
        const here = { lat: position.coords.latitude, lon: position.coords.longitude };
        setOutside(!inSpain(here));
        if (!inSpain(here)) {
          // abroad (or a faked location): the visitor picks a spot in Spain on the map instead
          setStatus("idle");
          setPicking(true);
          return;
        }
        setSpot(here);
        setAccuracy(Math.round(position.coords.accuracy));
      },
      (error) => {
        if (mine === attempt.current) setStatus(error.code === error.PERMISSION_DENIED ? "denied" : "failed");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, []);

  useEffect(() => {
    if (!spot) return;
    const controller = new AbortController();
    setStatus("loading");
    // the old answer's pins and cards do not belong to the new spot, radius or filters
    setFound(null);
    const params: Record<string, string[]> = {};
    for (const [k, v] of pairs) if (!NOT_SENT.has(k)) (params[k] ??= []).push(v);
    fetch("/v1/listings/nearby", {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      signal: controller.signal,
      body: JSON.stringify({
        ...spot,
        radius_m: radius,
        lang: locale,
        section: sectionKey,
        category,
        per_page: PER_PAGE,
        params,
      }),
    })
      .then(async (res) => {
        // 422: a spot outside Spain (or a radius the API does not know)
        if (!res.ok) throw new Error(String(res.status));
        setFound((await res.json()) as SearchResponse);
        setStatus("ready");
      })
      .catch((error: Error) => {
        if (error.name !== "AbortError") setStatus("error");
      });
    return () => controller.abort();
  }, [spot, radius, pairs, locale, sectionKey, category]);

  // started from a "where" menu (lib/near-me): the panel takes the results' place and comes into view
  useEffect(() => {
    if (!enabled) return;
    return listenForNearMe(() => {
      locate();
      requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    });
  }, [enabled, locate]);

  // the same page in any language: its section and category keys, not their words
  const page = `${sectionKey}/${categoryKey ?? ""}`;
  useEffect(() => {
    if (!enabled) return;
    const kept = readKept(page);
    if (!kept) return;
    setActive(true);
    setRadius(kept.radius);
    setOwn(ownText(kept.radius));
    setSpot(kept.spot);
  }, [enabled, page, ownText]);
  useEffect(() => {
    if (active && spot) writeKept({ page, spot, radius });
  }, [active, spot, radius, page]);

  const leave = () => {
    writeKept(null);
    attempt.current++;
    setActive(false);
    setSpot(null);
    setFound(null);
    setStatus("idle");
    setPicking(false);
  };

  const byId = useMemo(() => new Map((found?.items ?? []).map((item) => [item.id, item])), [found]);
  const markers = useMemo(
    () =>
      (found?.pins ?? []).map((pin) => {
        const item = byId.get(pin.id);
        const price = item && adPrice(item, locale, tListing);
        return {
          id: pin.id,
          at: pin,
          label: item?.title,
          detail: price ? `${price.money}${price.per ?? ""}` : undefined,
          href: item ? prefixed(locale, item.path) : undefined,
          open: t("open"),
        };
      }),
    [found, byId, locale, tListing, t],
  );
  const circle = useMemo(() => (spot ? { at: spot, radiusM: radius } : undefined), [spot, radius]);

  if (!enabled || !active) return <>{children}</>;

  // "7,5 km" in Spanish, "7.5 km" in English: the language's own decimal mark
  const kmText = (m: number) => t("km", { km: (m / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }) });
  const radiusText = (r: Radius) => (r < 1000 ? t("metres", { m: r }) : kmText(r));
  const distance = (item: Card) => {
    const m = item.distance_km != null ? Math.round(item.distance_km * 1000) : null;
    if (m == null) return undefined;
    return m < 1000 ? t("metres", { m: Math.max(50, Math.round(m / 50) * 50) }) : kmText(m);
  };
  const custom = !offeredRadius(radius);
  const takeOwn = () => {
    const typed = typedRadius(own);
    if (typed === null) return;
    setRadius(typed);
    setOwn(ownText(typed));
  };


  const CardView = jobs ? ListingCard : AdRow;
  const problem = status === "denied" || status === "failed" || status === "error";

  return (
    <div className="near-me" aria-live="polite" ref={panel}>
      <div className="near-me__bar">
        <strong>{t("title")}</strong>
        <div className="chips-row" role="group" aria-label={t("radius")}>
          {NEAR_RADII_M.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={r === radius}
              className={r === radius ? "chip chip--on" : "chip"}
              onClick={() => {
                setRadius(r);
                setOwn("");
              }}
            >
              {radiusText(r)}
            </button>
          ))}
          <form
            className={custom ? "chip chip--on near-me__own" : "chip near-me__own"}
            onSubmit={(e) => {
              e.preventDefault();
              takeOwn();
            }}
          >
            <input
              type="text"
              inputMode="decimal"
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              onBlur={takeOwn}
              placeholder={t("own")}
              aria-label={t("ownLabel")}
              size={4}
            />
            <span aria-hidden>{t("kmUnit")}</span>
          </form>
        </div>
        <button type="button" className="btn btn--outline btn--sm" onClick={leave}>
          <X size={16} aria-hidden />
          {t("leave")}
        </button>
      </div>

      {status === "locating" && <p className="muted">{t("locating")}</p>}
      {problem && (
        <p className="near-me__problem">
          {t(status === "denied" ? "denied" : status === "failed" ? "failed" : "error")}{" "}
          <button type="button" className="near-me__link" onClick={locate}>
            {t("retry")}
          </button>
        </p>
      )}
      {outside && <p className="near-me__problem" role="alert">{t("outside")}</p>}
      {accuracy != null && accuracy > radius && <p className="muted">{t("rough", { m: accuracy })}</p>}

      {(spot || picking || problem) && (
        <>
          <LazyMap
            center={spot ?? SPAIN_CENTRE}
            zoom={spot ? 15 : 6}
            circle={circle}
            markers={markers}
            onPick={(point) => {
              setAccuracy(null);
              setOutside(!inSpain(point));
              if (inSpain(point)) setSpot(point);
            }}
            pickHere={t("here")}
            label={t("mapLabel")}
            className="near-me__map"
          />
          <p className="muted near-me__hint">
            <Crosshair size={14} aria-hidden /> {t("tapHint")}
          </p>
        </>
      )}
      {!spot && status !== "locating" && !problem && (
        <button type="button" className="near-me__link" onClick={() => setPicking(true)}>
          {t("pick")}
        </button>
      )}

      {status === "loading" && <p className="muted">{t("loading")}</p>}
      {status === "ready" && found && (
        <>
          <p className="search-count">{t("found", { count: found.total, radius: radiusText(radius) })}</p>
          {found.total === 0 ? (
            <p className="muted">{t("empty")}</p>
          ) : (
            <ul className={listClass} {...LIST_ITEMS_MARK}>
              {found.items.map((item) => (
                <li key={item.id}>
                  <CardView listing={item} locale={locale} note={distance(item)} />
                </li>
              ))}
            </ul>
          )}
          {found.total > found.items.length && <p className="muted">{t("more", { shown: found.items.length })}</p>}
        </>
      )}
    </div>
  );
}
