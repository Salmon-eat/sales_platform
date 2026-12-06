"use client";

import { Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { COMPARE_LIMIT, useCompare } from "@/lib/saved";

/** "Compare" on a card: puts the ad in the comparison, or takes it out. Says so when four are picked. */
export function CompareToggle({ id }: { id: number }) {
  const t = useTranslations("compare");
  const { has, toggle } = useCompare();
  const [full, setFull] = useState(false);
  const picked = has(id);

  return (
    <>
      <button
        type="button"
        className={picked ? "compare-toggle compare-toggle--on" : "compare-toggle"}
        aria-pressed={picked}
        onClick={() => setFull(!toggle(id))}
      >
        <Scale size={14} aria-hidden /> {picked ? t("added") : t("add")}
      </button>
      {full && (
        <span className="compare-toggle__full" role="status">
          {t("full", { count: COMPARE_LIMIT })}
        </span>
      )}
    </>
  );
}
