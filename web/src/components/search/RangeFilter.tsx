"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { formatFilterNumber } from "@/lib/listing-format";
import { joinRange } from "@/lib/range-value";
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
 * "From – to" (price, year, kilometres), the way every classifieds site has it. The rest of the page
 * is plain links; this is the one filter that needs typing, so it is the one small client piece.
 */
export function RangeFilter({ param, label, unit, min, max, from, to, base, locale, bare = false }: Props) {
  const t = useTranslations("search");
  const router = usePendingRouter();
  const [lo, setLo] = useState(from === null ? "" : String(from));
  const [hi, setHi] = useState(to === null ? "" : String(to));
  const hint = (n: number | null) => (n === null ? "" : formatFilterNumber(param, n, locale));

  function apply(event: FormEvent) {
    event.preventDefault();
    const range = joinRange(lo, hi);
    const [url, query = ""] = base.split("?");
    const params = new URLSearchParams(query);
    params.delete(param);
    params.delete("page");
    if (range) params.set(param, range);
    const rest = params.toString().replace(/%2C/g, ",");
    router.push(rest ? `${url}?${rest}` : url, { scroll: false, list: true });
  }

  return (
    <form className="facet-group facet-range" onSubmit={apply}>
      {!bare && (
        <h3>
          {label}
          {unit && <span className="facet-range__unit">, {unit}</span>}
        </h3>
      )}
      <div className="facet-range__row">
        <input
          inputMode="numeric"
          aria-label={`${label}: ${t("rangeFrom")}`}
          placeholder={min === null ? t("rangeFrom") : `${t("rangeFrom")} ${hint(min)}`}
          value={lo}
          onChange={(e) => setLo(e.target.value)}
        />
        <span aria-hidden>–</span>
        <input
          inputMode="numeric"
          aria-label={`${label}: ${t("rangeTo")}`}
          placeholder={max === null ? t("rangeTo") : `${t("rangeTo")} ${hint(max)}`}
          value={hi}
          onChange={(e) => setHi(e.target.value)}
        />
        <button type="submit" className="btn btn--outline btn--sm">
          {t("rangeApply")}
        </button>
      </div>
    </form>
  );
}
