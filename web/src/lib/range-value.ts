/**
 * A range filter in the URL: "500-1500" both ends, "500-" from 500, "-1500" up to 1 500. One reading and
 * writing of it for every form that sets one (the filters panel, the head search).
 */
export function splitRange(value: string | null | undefined): [string, string] {
  const [lo = "", hi = ""] = (value ?? "").split("-");
  return [lo, hi];
}

/** The range as the URL takes it, digits only; empty when neither end is typed. */
export function joinRange(lo: string, hi: string): string {
  const a = lo.replace(/\D/g, "");
  const b = hi.replace(/\D/g, "");
  return a || b ? `${a}-${b}` : "";
}

/** What a closed range field reads: "500 – 1 500 €", "desde 500 €", "hasta 1 500 €", or null for none. */
export function describeRange(
  value: string | null | undefined,
  { format, from, upTo, unit }: { format: (n: number) => string; from: string; upTo: string; unit: string },
): string | null {
  const [lo, hi] = splitRange(value);
  if (lo && hi) return `${format(+lo)} – ${format(+hi)} ${unit}`;
  if (lo) return `${from} ${format(+lo)} ${unit}`;
  if (hi) return `${upTo} ${format(+hi)} ${unit}`;
  return null;
}
