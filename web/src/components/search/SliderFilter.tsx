"use client";

import { useLocale, useTranslations } from "next-intl";
import { type CSSProperties, useState } from "react";

import type { FacetSlider } from "@/lib/facets";
import { usePendingRouter } from "@/lib/use-pending-router";
import { useSettle } from "@/lib/use-settle";

type Props = {
  slider: FacetSlider;
  /** the value chosen now; null = any */
  value: number | null;
  /** the current list without this filter; the chosen value is added to it */
  base: string;
};

/** "Salary from" as a slider: drag to the lowest pay you want; the list follows once you let go. */
export function SliderFilter({ slider, value, base }: Props) {
  const t = useTranslations("search");
  const number = new Intl.NumberFormat(useLocale());
  const router = usePendingRouter();
  const [current, setCurrent] = useState(value ?? 0);
  const { settle, cancel } = useSettle();

  function go(next: number) {
    const [path, query = ""] = base.split("?");
    const params = new URLSearchParams(query);
    params.delete(slider.param);
    params.delete("page");
    if (next > 0) params.set(slider.param, String(next));
    const rest = params.toString().replace(/%2C/g, ",");
    router.push(rest ? `${path}?${rest}` : path, { scroll: false, list: true });
  }

  function move(next: number) {
    setCurrent(next);
    if (next === (value ?? 0)) return cancel();
    settle(() => go(next));
  }

  const shown = current > 0 ? t(slider.valueKey, { amount: number.format(current) }) : t("anyValue");
  const percent = (current / slider.max) * 100;
  return (
    <div className="facet-group facet-slider">
      <output className="facet-slider__value">{shown}</output>
      <input
        type="range"
        min={0}
        max={slider.max}
        step={slider.step}
        value={current}
        aria-label={shown}
        aria-valuetext={shown}
        style={{ "--filled": `${percent}%` } as CSSProperties}
        onChange={(event) => move(Number(event.target.value))}
      />
      <div className="facet-slider__ends" aria-hidden>
        <span>0</span>
        <span>{number.format(slider.max)}+</span>
      </div>
    </div>
  );
}
