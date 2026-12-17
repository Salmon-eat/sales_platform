import { MapPin } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { CompanyLogo, VerifiedBadge } from "@/components/companies/CompanyBits";
import type { Locale } from "@/i18n/routing";
import { companyPath } from "@/lib/routes";
import type { CompanyCard } from "@/lib/types";

const TRADES_SHOWN = 2;

/** A row of firms from the catalogue, in its order; "see all" continues it there. No firms, no block. */
export async function HomeCompanies({ companies, locale }: { companies: CompanyCard[]; locale: Locale }) {
  if (companies.length === 0) return null;
  const t = await getTranslations("companies");
  const th = await getTranslations("home");

  return (
    <section className="home-block home-firms">
      <div className="home-block__head">
        <h2>{t("title")}</h2>
        <Link href={companyPath(locale)} className="home-block__link">
          {th("seeAll")}
        </Link>
      </div>
      <ul className="home-firms__list">
        {companies.map((firm) => (
          <li key={firm.id}>
            {/* the whole card opens the firm's page */}
            <Link href={companyPath(locale, firm.slug)} className="home-firm">
              <CompanyLogo logo={firm.logo} className="home-firm__logo" size={22} />
              <span className="home-firm__body">
                <strong className="home-firm__name">{firm.name}</strong>
                {firm.is_verified && <VerifiedBadge label={t("verified")} hint={t("verifiedHint")} />}
                {firm.city_name && (
                  <span className="home-firm__meta">
                    <MapPin size={13} aria-hidden /> {firm.city_name}
                  </span>
                )}
                {firm.categories.length > 0 && (
                  <span className="home-firm__meta">{firm.categories.slice(0, TRADES_SHOWN).join(" · ")}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
