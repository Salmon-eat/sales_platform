"use client";

import { Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { COMPARE_LIMIT, type CompareRefusal, useCompare } from "@/lib/saved";

/** "Compare" on a card: puts the ad in the comparison, or takes it out. Says why when it cannot: four are
 * picked already, or the picked ones are of another category (a motorbike is not compared with a car). */
export function CompareToggle({ id, kind }: { id: number; kind: string }) {
  const t = useTranslations("compare");
  const { has, toggle } = useCompare();
  const [refused, setRefused] = useState<CompareRefusal>(null);
  const picked = has(id);

  return (
    <>
      <button
        type="button"
        className={picked ? "compare-toggle compare-toggle--on" : "compare-toggle"}
        aria-pressed={picked}
        onClick={() => setRefused(toggle(id, kind))}
      >
        <Scale size={14} aria-hidden /> {picked ? t("added") : t("add")}
      </button>
      {refused && (
        <span className="compare-toggle__full" role="status">
          {refused === "full" ? t("full", { count: COMPARE_LIMIT }) : t("otherKind")}
        </span>
      )}
    </>
  );
}
