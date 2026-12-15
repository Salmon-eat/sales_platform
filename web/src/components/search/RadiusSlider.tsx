"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, useState } from "react";

import { NEAR_MAX_M, NEAR_MIN_M } from "@/lib/near-me";
import { rangeScale, SLIDER_STEPS } from "@/lib/range-scale";
import { useSettle } from "@/lib/use-settle";

// curved: most of the track goes to the first few kilometres, where "near me" is meant
const SCALE = rangeScale(NEAR_MIN_M, NEAR_MAX_M);

type Props = {
  radius: number;
  onChange: (radius: number) => void;
  /** "600 m", "7,5 km" in the page's language */
  show: (radius: number) => string;
};

/** The "near me" radius as a slider: the label follows the hand, the search once it rests. */
export function RadiusSlider({ radius, onChange, show }: Props) {
  const t = useTranslations("search.near");
  const [pos, setPos] = useState(() => SCALE.toPos(radius));
  // a radius set from outside (the one kept from before a reload) moves the handle; our own does not
  const [seen, setSeen] = useState(radius);
  if (radius !== seen) {
    setSeen(radius);
    if (SCALE.toValue(pos) !== radius) setPos(SCALE.toPos(radius));
  }
  const { settle } = useSettle();
  const current = SCALE.toValue(pos);

  return (
    <div className="facet-slider near-me__radius">
      <output className="facet-slider__value">{t("radiusValue", { radius: show(current) })}</output>
      <input
        type="range"
        min={0}
        max={SLIDER_STEPS}
        value={pos}
        aria-label={t("radius")}
        aria-valuetext={show(current)}
        style={{ "--filled": `${(pos / SLIDER_STEPS) * 100}%` } as CSSProperties}
        onChange={(event) => {
          const next = Number(event.target.value);
          setPos(next);
          settle(() => onChange(SCALE.toValue(next)));
        }}
      />
      <div className="facet-slider__ends" aria-hidden>
        <span>{show(NEAR_MIN_M)}</span>
        <span>{show(NEAR_MAX_M)}</span>
      </div>
    </div>
  );
}
