import { ArrowRight, Check } from "lucide-react";
import { getMessages, getTranslations } from "next-intl/server";

import Link from "@/components/SiteLink";
import type { Locale } from "@/i18n/routing";
import { specialistsHref } from "@/lib/specialists";
import type { RequestDirection } from "@/lib/types";

type Props = {
  direction: RequestDirection;
  locale: Locale;
  /** the phone's card between the results: the title, a line and the button, without the list */
  compact?: boolean;
};

/**
 * The block of the Citobazar specialists of a direction (the client's spec, 2026-12-18): what the team does,
 * a button to its form, and the extra buttons a direction offers (real estate: a viewing, a valuation).
 */
export async function SpecialistsCard({ direction, locale, compact = false }: Props) {
  const [t, tBlock, messages] = await Promise.all([
    getTranslations(`specialists.directions.${direction.key}` as "specialists.directions.realty"),
    getTranslations("specialists"),
    getMessages({ locale }),
  ]);
  // the points are the direction's own words, as many as it has
  const points = Object.entries(messages.specialists.directions[direction.key].points);
  return (
    <section className={compact ? "rail-card specialists-card specialists-card--compact" : "rail-card specialists-card"}>
      <p className="specialists-card__badge">{tBlock("badge")}</p>
      <h2 className="rail-card__title">{t("title")}</h2>
      <p className="specialists-card__lead">{t("lead")}</p>
      {!compact && (
        <ul className="rail-points">
          {points.map(([key, text]) => (
            <li key={key}>
              <Check size={15} strokeWidth={3} aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      )}
      <Link href={specialistsHref(locale, direction.key)} className="btn btn--primary rail-card__cta">
        {t("cta")}
        <ArrowRight size={17} aria-hidden />
      </Link>
      {!compact && direction.shortcuts.length > 0 && (
        <div className="specialists-card__more">
          {direction.shortcuts.map((need) => (
            <Link key={need} href={specialistsHref(locale, direction.key, need)} className="btn btn--outline btn--sm">
              {t(`needs.${need}` as "needs.viewing")}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
