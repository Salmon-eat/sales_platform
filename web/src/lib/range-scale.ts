/**
 * Where a "from – to" slider's handle stands and what number it means. Prices and kilometres spread
 * wide (600 € next to 90 000 €), so for them the track is curved: its first half covers the cheap end
 * where most ads are. Years spread little and stay straight.
 */

/** Positions on the track; fine enough for any range we show. */
export const SLIDER_STEPS = 1000;

/** Wider than this (max / min) and a straight track leaves the cheap end in a few pixels. */
const CURVE_FROM = 10;

export type RangeScale = {
  /** the number a position means, rounded to a readable one (12 400, not 12 371; years stay whole) */
  toValue: (pos: number) => number;
  /** the position a number stands at; numbers outside the range stand at its ends */
  toPos: (value: number) => number;
};

/** The rounding unit: a hundredth of the range's size, as a power of ten (23 000 € → 100, 24 years → 1). */
export function roundingUnit(span: number): number {
  return span < 100 ? 1 : 10 ** (Math.floor(Math.log10(span)) - 2);
}

export function rangeScale(min: number, max: number): RangeScale {
  const span = max - min;
  const curve = max / Math.max(min, 1) >= CURVE_FROM ? 2 : 1;
  const unit = roundingUnit(span);
  return {
    toValue: (pos) => {
      if (pos <= 0) return min;
      if (pos >= SLIDER_STEPS) return max;
      const value = min + span * (pos / SLIDER_STEPS) ** curve;
      return Math.min(max, Math.max(min, Math.round(value / unit) * unit));
    },
    toPos: (value) => {
      if (span <= 0 || value <= min) return 0;
      if (value >= max) return SLIDER_STEPS;
      return Math.round(((value - min) / span) ** (1 / curve) * SLIDER_STEPS);
    },
  };
}
