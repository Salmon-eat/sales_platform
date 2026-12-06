/** The client's headline figures for the PRO service (marketing numbers, not counted from the board). */
export const PRO_STATS = [
  { key: "companies", value: 100, kind: "count" },
  { key: "candidates", value: 5000, kind: "count" },
  { key: "hires", value: 300, kind: "count" },
  { key: "satisfaction", value: 0.9, kind: "percent" },
] as const;

export type ProStat = (typeof PRO_STATS)[number];

/** "+5.000" / "+5,000" / "90 %" as the language writes it; also every in-between value of the count-up. */
export function formatProStat(locale: string, stat: ProStat, value: number): string {
  if (stat.kind === "percent") return new Intl.NumberFormat(locale, { style: "percent" }).format(value);
  // "always": Spanish leaves 4-digit numbers ungrouped by default, the client's mock-up shows 5.000
  return `+${new Intl.NumberFormat(locale, { useGrouping: "always" }).format(Math.round(value))}`;
}
