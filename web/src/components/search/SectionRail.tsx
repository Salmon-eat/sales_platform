import { ChevronRight, Check } from "lucide-react";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { getTranslations } from "next-intl/server";

import { CompanyLogo } from "@/components/companies/CompanyBits";
import { SpecialistsCard } from "@/components/specialists/SpecialistsCard";
import type { Locale } from "@/i18n/routing";
import { getRequestDirections, orFallback, sectionFirms } from "@/lib/api";
import { localizedPath } from "@/lib/routes";
import { directionOfPage } from "@/lib/specialists";

const POINTS = ["publish", "manage", "leads", "highlight"] as const;

type Props = {
  /** the page: a section, or a category page of its own look (the drivers); words in rail.<page> */
  page: string;
  /** the section whose firms the PRO card names */
  sectionKey: string;
  locale: Locale;
};

/**
 * The column on the right of a page's list (SECTION_UI.rail, the client's spec of 2026-12-18): Citobazar
 * PRO for the businesses of the trade, then the Citobazar specialists of the page's direction while it takes
 * requests.
 */
export async function SectionRail({ page, sectionKey, locale }: Props) {
  const [t, tPro, { items: firms }, directions] = await Promise.all([
    getTranslations(`rail.${page}` as "rail.motor"),
    getTranslations("rail.pro"),
    // real firms of the trade only; with none yet, the card is just the invitation
    sectionFirms(locale, sectionKey),
    orFallback(getRequestDirections(), []),
  ]);
  const direction = directionOfPage(directions, page);
  // the company form is in the account; a visitor who is not signed in is asked to sign in first
  const register = localizedPath(locale, { type: "static", key: "account" });

  return (
    <aside className="section-rail">
      <section className="rail-card">
        <p className="specialists-card__badge">{tPro("badge")}</p>
        <h2 className="rail-card__title">{t("question")}</h2>
        {firms.length > 0 && (
          <ul className="rail-services rail-firms">
            {firms.map((firm) => (
              <li key={firm.id}>
                <Link href={localizedPath(locale, { type: "company", slug: firm.slug })}>
                  <CompanyLogo logo={firm.logo} className="rail-firm__logo" size={18} />
                  <span className="rail-firm__name">{firm.name}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <ul className="rail-points">
          {POINTS.map((key) => (
            <li key={key}>
              <Check size={15} strokeWidth={3} aria-hidden />
              {t(`points.${key}`)}
            </li>
          ))}
        </ul>
        <Link href={register} className="btn btn--primary rail-card__cta">
          {tPro("cta")}
        </Link>
      </section>
      {direction && <SpecialistsCard direction={direction} locale={locale} />}
    </aside>
  );
}
