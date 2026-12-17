import { Plus } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { AuctionsTeaser } from "@/components/auctions/AuctionsTeaser";
import { AdSearch } from "@/components/home/AdSearch";
import { HomeAds } from "@/components/home/HomeAds";
import { HomeCompanies } from "@/components/home/HomeCompanies";
import { MainCategories } from "@/components/home/MainCategories";
import { ProBanner } from "@/components/home/ProBanner";
import { ViewedHistory } from "@/components/home/ViewedHistory";
import type { Locale } from "@/i18n/routing";
import { localizedPath, prefixed } from "@/lib/routes";
import type { Home } from "@/lib/types";

/** The home page of the classifieds: search, the sections, the paid TOP ads (labelled as advertising),
 * the newest ads, a row per featured section (Motor, Inmobiliaria), a row of firms and the visitor's own history of
 * opened ads. Empty blocks are not shown. */
export async function HomeShowcase({ locale, home }: { locale: Locale; home: Home }) {
  const t = await getTranslations("home");
  const number = new Intl.NumberFormat(locale);

  return (
    <>
      <section className="home-search">
        <div className="container">
          <h1>{t("searchTitle")}</h1>
          <AdSearch sections={home.sections} />
          {/* the client asked for no zero counters: an empty board shows no numbers at all */}
          {home.totals.listings > 0 && (
            <p className="home-search__stats">
              <strong>{number.format(home.totals.listings)}</strong> {t("statsListings")}
              {home.totals.today > 0 && (
                <>
                  <span aria-hidden> · </span>
                  <strong>{number.format(home.totals.today)}</strong> {t("statsToday")}
                </>
              )}
              <span aria-hidden> · </span>
              <strong>{home.totals.sections}</strong> {t("statsSections")}
            </p>
          )}
        </div>
      </section>

      <div className="container home-content">
        <MainCategories locale={locale} />

        <AuctionsTeaser locale={locale} />

        <ProBanner locale={locale} />

        <HomeAds title={t("topTitle")} label={t("topLabel")} listings={home.top ?? []} locale={locale} />

        <HomeAds
          title={t("freshAds")}
          more={{ href: `${localizedPath(locale, { type: "search" })}?sort=new`, text: t("seeAll") }}
          listings={home.fresh}
          locale={locale}
        />

        {(home.strips ?? []).map((strip) => (
          <HomeAds
            key={strip.key}
            title={strip.name}
            more={{ href: prefixed(locale, strip.slug), text: t("seeAll") }}
            listings={strip.listings}
            locale={locale}
          />
        ))}

        <HomeCompanies companies={home.companies ?? []} locale={locale} />

        {/* the ads this visitor opened; hidden if there are none */}
        <ViewedHistory />

        <section className="home-cta">
          <span className="home-cta__icon" aria-hidden>
            <Plus size={22} />
          </span>
          <div>
            <strong>{t("ctaTitle")}</strong>
            <p>{t("ctaText")}</p>
          </div>
          <Link href={localizedPath(locale, { type: "static", key: "publish" })} className="btn btn--primary btn--lg">
            {t("ctaButton")}
          </Link>
        </section>
      </div>
    </>
  );
}
