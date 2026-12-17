import { ArrowRight } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { PRO_REQUEST_ANCHOR } from "@/components/pro/ProPage";
import { localizedPath } from "@/lib/routes";

import { CountUp } from "./CountUp";
import { PRO_STATS } from "./pro-stats";

const PHOTO_WIDTHS = [640, 1200] as const;

/** The home page invitation for companies: what Citobazar PRO promises, its figures and the way to ask
 * PRO for staff (the request form on the PRO page, not self-service job posting). */
export async function ProBanner({ locale }: { locale: Locale }) {
  const t = await getTranslations("home.pro");
  const tPro = await getTranslations("proPage");
  const request = `${localizedPath(locale, { type: "agency", key: "pro" })}#${PRO_REQUEST_ANCHOR}`;

  return (
    <section id="pro" className="pro-banner" aria-labelledby="pro-banner-title">
      <div className="pro-banner__body">
        <span className="pro-banner__badge">{t("badge")}</span>
        <h2 id="pro-banner-title">{t("title")}</h2>
        <p className="pro-banner__lead">{t("lead")}</p>
        <dl className="pro-banner__stats">
          {PRO_STATS.map((stat) => (
            <div key={stat.key}>
              <dt>{t(stat.key)}</dt>
              <dd>
                <CountUp locale={locale} statKey={stat.key} />
              </dd>
            </div>
          ))}
        </dl>
        <Link href={request} className="btn btn--primary btn--lg">
          {tPro("companiesButton")}
          <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
      <img
        className="pro-banner__photo"
        src={`/home/pro-team-${PHOTO_WIDTHS[1]}.webp`}
        srcSet={PHOTO_WIDTHS.map((w) => `/home/pro-team-${w}.webp ${w}w`).join(", ")}
        sizes="(max-width: 900px) 100vw, 50vw"
        alt=""
        loading="lazy"
        decoding="async"
      />
    </section>
  );
}
