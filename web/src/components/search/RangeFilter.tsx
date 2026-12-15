"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, type FormEvent, type PointerEvent, useRef, useState } from "react";

import { formatFilterNumber } from "@/lib/listing-format";
import { rangeScale, SLIDER_STEPS } from "@/lib/range-scale";
import { joinRange } from "@/lib/range-value";
import { useSettle } from "@/lib/use-settle";
import { usePendingRouter } from "@/lib/use-pending-router";

type Props = {
  /** query key: "price", "a.year", "a.km" */
  param: string;
  label: string;
  unit: string | null;
  /** what the ads on offer span: shown as the inputs' hints */
  min: number | null;
  max: number | null;
  from: number | null;
  to: number | null;
  /** the current list without this filter; the chosen range is added to it */
  base: string;
  locale: string;
  /** inside a block that already names it: no heading of its own */
  bare?: boolean;
};

/**
 * "From – to" (price, year, kilometres): a slider with two handles over what the ads span, and the two
 * fields under it for an exact number. A handle at its end means "no limit" on that side.
 */
export function RangeFilter({ param, label, unit, min, max, from, to, base, locale, bare = false }: Props) {
  const t = useTranslations("search");
  const router = usePendingRouter();
  const [lo, setLo] = useState(from === null ? "" : String(from));
  const [hi, setHi] = useState(to === null ? "" : String(to));
  const hint = (n: number | null) => (n === null ? "" : formatFilterNumber(param, n, locale));
  const { settle, cancel } = useSettle();
  // a slider needs a span: with one price on offer there is nothing to drag between
  const scale = min !== null && max !== null && max > min ? rangeScale(min, max) : null;
  // where the handles stand is kept apart from the numbers: a step off the end may still round to it
  const placeOf = (text: string, end: number) => (scale && text ? scale.toPos(Number(text.replace(/\D/g, ""))) : end);
  const [loPos, setLoPos] = useState(() => placeOf(lo, 0));
  const [hiPos, setHiPos] = useState(() => placeOf(hi, SLIDER_STEPS));

  function go(nextLo: string, nextHi: string) {
    const range = joinRange(nextLo, nextHi);
    const [url, query = ""] = base.split("?");
    const params = new URLSearchParams(query);
    params.delete(param);
    params.delete("page");
    if (range) params.set(param, range);
    const rest = params.toString().replace(/%2C/g, ",");
    router.push(rest ? `${url}?${rest}` : url, { scroll: false, list: true });
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    cancel();
    go(lo, hi);
  }

  // a handle at its end, or at a number that rounds to the end, sets no limit on that side
  const numberAt = (pos: number, end: number) => {
    if (!scale) return "";
    const value = scale.toValue(pos);
    return value === scale.toValue(end) ? "" : String(value);
  };

  // which handle a tap on the track took: it follows the finger until it is lifted
  const grabbed = useRef<"lo" | "hi" | null>(null);
  const posAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * SLIDER_STEPS);
  };
  const moveGrabbed = (pos: number) => {
    if (grabbed.current === "lo") slide(Math.min(pos, hiPos), hiPos);
    else if (grabbed.current === "hi") slide(loPos, Math.max(pos, loPos));
  };

  /** A tap on the track, not on a handle: the nearer handle comes there (on a tie, the side it lies on). */
  function tapTrack(event: PointerEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLInputElement) return; // a handle itself: the input drags it
    const pos = posAt(event);
    const toLo = Math.abs(pos - loPos);
    const toHi = Math.abs(pos - hiPos);
    grabbed.current = toLo < toHi || (toLo === toHi && pos < loPos) ? "lo" : "hi";
    event.currentTarget.setPointerCapture(event.pointerId);
    moveGrabbed(pos);
  }

  /** A handle moved: the fields follow at once, the list once the hand rests (a drag is not a click per step). */
  function slide(nextLoPos: number, nextHiPos: number) {
    const nextLo = numberAt(nextLoPos, 0);
    const nextHi = numberAt(nextHiPos, SLIDER_STEPS);
    setLoPos(nextLoPos);
    setHiPos(nextHiPos);
    setLo(nextLo);
    setHi(nextHi);
    settle(() => go(nextLo, nextHi));
  }

  return (
    <form className="facet-group facet-range" onSubmit={apply}>
      {!bare && (
        <h3>
          {label}
          {unit && <span className="facet-range__unit">, {unit}</span>}
        </h3>
      )}
      {scale && (
        <div
          className="facet-range__slider"
          style={{ "--lo": `${(loPos / SLIDER_STEPS) * 100}%`, "--hi": `${(hiPos / SLIDER_STEPS) * 100}%` } as CSSProperties}
          onPointerDown={tapTrack}
          onPointerMove={(event) => grabbed.current && moveGrabbed(posAt(event))}
          onPointerUp={() => (grabbed.current = null)}
          onPointerCancel={() => (grabbed.current = null)}
        >
          <input
            type="range"
            min={0}
            max={SLIDER_STEPS}
            value={loPos}
            aria-label={`${label}: ${t("rangeFrom")}`}
            onChange={(e) => slide(Math.min(Number(e.target.value), hiPos), hiPos)}
          />
          <input
            type="range"
            min={0}
            max={SLIDER_STEPS}
            value={hiPos}
            aria-label={`${label}: ${t("rangeTo")}`}
            onChange={(e) => slide(loPos, Math.max(Number(e.target.value), loPos))}
          />
        </div>
      )}
      <div className="facet-range__row">
        <input
          inputMode="numeric"
          aria-label={`${label}: ${t("rangeFrom")}`}
          placeholder={min === null ? t("rangeFrom") : `${t("rangeFrom")} ${hint(min)}`}
          value={lo}
          onChange={(e) => {
            setLo(e.target.value);
            setLoPos(placeOf(e.target.value, 0));
          }}
        />
        <span aria-hidden>–</span>
        <input
          inputMode="numeric"
          aria-label={`${label}: ${t("rangeTo")}`}
          placeholder={max === null ? t("rangeTo") : `${t("rangeTo")} ${hint(max)}`}
          value={hi}
          onChange={(e) => {
            setHi(e.target.value);
            setHiPos(placeOf(e.target.value, SLIDER_STEPS));
          }}
        />
        <button type="submit" className="btn btn--outline btn--sm">
          {t("rangeApply")}
        </button>
      </div>
    </form>
  );
}
