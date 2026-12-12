import { ArrowRight, Check, ChevronRight } from "lucide-react";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { getTranslations } from "next-intl/server";

import { CompanyLogo } from "@/components/companies/CompanyBits";
import type { Locale } from "@/i18n/routing";
import { sectionFirms } from "@/lib/api";
import { iconByName } from "@/lib/category-icons";
import { localizedPath } from "@/lib/routes";
import { sectionUi } from "@/lib/sections";

const POINTS = ["publish", "manage", "leads", "highlight", "profile"] as const;

/**
 * The column on the right of a section's list (SECTION_UI.rail). Words in messages rail.<section key>.
 * "agency": a pitch to businesses of the trade with a way to register, then the agency's services.
 * "publish": a dark card inviting everybody to post an ad for free.
 */
export async function SectionRail({ sectionKey, locale }: { sectionKey: string; locale: Locale }) {
  const rail = sectionUi(sectionKey).rail;
  if (!rail) return null;
  const t = await getTranslations(`rail.${sectionKey}` as "rail.inmobiliaria");
  if (rail.pitch === "publish") {
    const tp = await getTranslations(`rail.${sectionKey}` as "rail.motor");
    return (
      <aside className="section-rail">
        <section className="rail-card rail-card--dark">
          <h2 className="rail-card__title">{tp("title")}</h2>
          <ul className="rail-points">
            {rail.points.map((key) => (
              <li key={key}>
                <Check size={15} strokeWidth={3} aria-hidden />
                {tp(`points.${key}` as "points.fast")}
              </li>
            ))}
          </ul>
          <Link href={localizedPath(locale, { type: "static", key: "publish" })} className="btn btn--primary rail-card__cta">
            {tp("cta")}
            <ArrowRight size={17} aria-hidden />
          </Link>
          <p className="rail-card__motto">{tp("motto")}</p>
        </section>
      </aside>
    );
  }
  // the company form is in the account; a visitor who is not signed in is asked to sign in first
  const register = localizedPath(locale, { type: "static", key: "account" });
  const contact = localizedPath(locale, { type: "static", key: "contact" });
  // real firms of the trade only; with none yet, the card is just the invitation
  const { items: firms } = await sectionFirms(locale, sectionKey);

  return (
    <aside className="section-rail">
      <section className="rail-card">
        <h2 className="rail-card__title">{t("title")}</h2>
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
        <p className="rail-card__question">{t("question")}</p>
        <ul className="rail-points">
          {POINTS.map((key) => (
            <li key={key}>
              <Check size={15} strokeWidth={3} aria-hidden />
              {t(`points.${key}`)}
            </li>
          ))}
        </ul>
        <Link href={register} className="btn btn--primary rail-card__cta">
          {t("cta")}
        </Link>
      </section>
      <section className="rail-card">
        <h2 className="rail-card__title">{t("servicesTitle")}</h2>
        <ul className="rail-services">
          {rail.services.map((service) => {
            const Icon = iconByName(service.icon);
            return (
              <li key={service.key}>
                <Link href={contact}>
                  <Icon size={18} aria-hidden />
                  <span>{t(`services.${service.key}` as "services.valuation")}</span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </aside>
  );
}
