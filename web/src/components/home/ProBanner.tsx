import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";

/** The client's headline figures for the PRO service (marketing numbers, not counted from the board). */
const STATS = [
  { key: "companies", value: 100 },
  { key: "candidates", value: 5000 },
  { key: "hires", value: 300 },
  { key: "satisfaction", value: 0.9, percent: true },
] as const;

const PHOTO_WIDTHS = [640, 1200] as const;

/** The home page invitation for companies: what Citobazar PRO promises, its figures and a way to post a job. */
export async function ProBanner({ locale }: { locale: Locale }) {
  const t = await getTranslations("home.pro");
  const count = new Intl.NumberFormat(locale, { useGrouping: "always" });
  const percent = new Intl.NumberFormat(locale, { style: "percent" });

  return (
    <section className="pro-banner" aria-labelledby="pro-banner-title">
      <div className="pro-banner__body">
        <span className="pro-banner__badge">{t("badge")}</span>
        <h2 id="pro-banner-title">{t("title")}</h2>
        <p className="pro-banner__lead">{t("lead")}</p>
        <dl className="pro-banner__stats">
          {STATS.map((stat) => (
            <div key={stat.key}>
              <dt>{t(stat.key)}</dt>
              <dd>
                {"percent" in stat ? percent.format(stat.value) : `+${count.format(stat.value)}`}
              </dd>
            </div>
          ))}
        </dl>
        <Link href={localizedPath(locale, { type: "static", key: "publish" })} className="btn btn--primary btn--lg">
          {t("button")}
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
