import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { iconByName } from "@/lib/category-icons";
import { localizedPath } from "@/lib/routes";
import { sectionUi } from "@/lib/sections";

const POINTS = ["publish", "manage", "leads", "highlight", "profile"] as const;

/**
 * The column on the right of a section's list (SECTION_UI.rail): a pitch to businesses of the trade with
 * a way to register, then the agency's services. Words in messages rail.<section key>.
 */
export async function SectionRail({ sectionKey, locale }: { sectionKey: string; locale: Locale }) {
  const rail = sectionUi(sectionKey).rail;
  if (!rail) return null;
  const t = await getTranslations(`rail.${sectionKey}` as "rail.inmobiliaria");
  // the company form is in the account; a visitor who is not signed in is asked to sign in first
  const register = localizedPath(locale, { type: "static", key: "account" });
  const contact = localizedPath(locale, { type: "static", key: "contact" });

  return (
    <aside className="section-rail">
      <section className="rail-card">
        <h2 className="rail-card__title">{t("title")}</h2>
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
