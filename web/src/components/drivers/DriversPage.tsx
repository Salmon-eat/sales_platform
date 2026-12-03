import { ArrowRight, ArrowUpRight, Briefcase } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { ApplicationForm } from "@/components/apply/ApplicationForm";
import { Steps } from "@/components/apply/Steps";
import { PhotoBanner } from "@/components/search/SectionBanner";
import { SearchBox } from "@/components/search/SearchBox";
import type { Locale } from "@/i18n/routing";
import { getListingStats, orFallback, searchListings } from "@/lib/api";
import { categoryPath, findCategory, getApplicationOptions, servicePath } from "@/lib/application-options";
import { iconByName } from "@/lib/category-icons";
import { facetValueLabel } from "@/lib/facets";
import { type AppRoute, localizedPath, prefixed } from "@/lib/routes";
import { href as withQuery } from "@/lib/search-url";
import { JOBS_SECTION } from "@/lib/sections";
import type { SearchResponse } from "@/lib/types";

import { DriverJobCard } from "./DriverJobCard";
import { DRIVERS_PAGE } from "./drivers-page";

// Agency service variants (licence B, C, CE): content, not data
const DOCUMENT_OPTIONS = 3;

type Direction = { code: string; title: string; accent?: string; text: string; meta: string; href: string };
type IconLink = { key: string; label: string; href: string; icon: string };

const NO_OFFERS: Pick<SearchResponse, "items" | "facets"> = { items: [], facets: [] };
const TICKS = ["tickContracts", "tickSalaries", "tickRoutes", "tickStart"] as const;

/** Agency landing page for CE truck drivers (spec §6 "Agency pages"). */
export async function DriversPage({ locale }: { locale: Locale }) {
  const t = await getTranslations("drivers");
  const tApply = await getTranslations("apply");
  const tSearch = await getTranslations("search");
  const { taxonomy, sectors, cities } = await getApplicationOptions(locale);
  const { profession, sector, transport } = DRIVERS_PAGE;
  const conductorCe = findCategory(taxonomy, profession);
  const transportSector = findCategory(taxonomy, sector);
  const [ceStats, offers] = await Promise.all([
    orFallback(getListingStats(profession), { total: 0, today: 0 }),
    // the offers bring the filters with their labels: the tiles and the specialities name them as the list does
    orFallback(searchListings(locale, JOBS_SECTION, [["category", profession]], 60), NO_OFFERS),
  ]);

  const ceJobs = categoryPath(taxonomy, locale, profession);
  const path = (route: AppRoute) => localizedPath(locale, route);
  const jobsList = ceJobs ? prefixed(locale, ceJobs) : path({ type: "list", key: "work" });
  const sectorPath = categoryPath(taxonomy, locale, sector);
  const sectionPaths = Object.fromEntries(taxonomy.sections.map((s) => [s.key, prefixed(locale, s.slug)]));

  const option = (key: string, value: string) => {
    const group = offers.facets.find((g) => g.key === key);
    const found = group?.values.find((v) => v.value === value);
    return group && found ? facetValueLabel(group, value, found.label, tSearch) : null;
  };
  const transportOptions = offers.facets.find((g) => g.key === transport.key)?.values ?? [];
  const specialties: IconLink[] = [
    ...(conductorCe ? [{ key: "all", label: conductorCe.name, href: jobsList, icon: DRIVERS_PAGE.professionIcon }] : []),
    ...transportOptions.map((o) => ({
      key: o.value,
      label: o.label ?? o.value,
      href: withQuery(jobsList, [[transport.key, o.value]]),
      icon: transport.icons[o.value as keyof typeof transport.icons] ?? DRIVERS_PAGE.professionIcon,
    })),
    ...(transportSector && sectorPath
      ? [{ key: "sector", label: transportSector.name, href: prefixed(locale, sectorPath), icon: DRIVERS_PAGE.sectorIcon }]
      : []),
  ];
  const tiles: IconLink[] = [
    { key: "all", label: t("allOffers"), href: jobsList, icon: "layout-grid" },
    ...DRIVERS_PAGE.tiles.flatMap(({ choice: [key, value], icon }) => {
      const label = option(key, value);
      return label ? [{ key: `${key}:${value}`, label, href: withQuery(jobsList, [[key, value]]), icon }] : [];
    }),
  ];
  const featured = offers.items.slice(0, DRIVERS_PAGE.featured);
  const service = (esSlug: string) => {
    const to = servicePath(taxonomy, locale, esSlug);
    return to ? prefixed(locale, to) : path({ type: "list", key: "services" });
  };
  const directions: Direction[] = [
    {
      code: "01",
      title: t("d1Title"),
      accent: "CE",
      text: t("d1Text"),
      meta: t("d1Meta", { count: ceStats.total }),
      href: jobsList,
    },
    {
      code: "02",
      title: t("d2Title"),
      accent: "95",
      text: t("d2Text"),
      meta: t("d2Meta"),
      href: service("cap-95"),
    },
    {
      code: "03",
      title: t("d3Title"),
      text: t("d3Text"),
      meta: t("d3Meta", { count: DOCUMENT_OPTIONS }),
      href: service("canje-permiso"),
    },
  ];

  return (
    <>
      <div className="container drivers-top">
        <PhotoBanner
          photo="drivers"
          className="section-banner--drivers"
          head={
            <span className="drivers-badge">
              <Briefcase size={16} strokeWidth={2.2} aria-hidden />
              {t("badge")}
            </span>
          }
          titleAs="h1"
          title={t.rich("heroTitle", { accent: (part) => <em>{part}</em> })}
          lead={t("heroLead")}
          ticks={TICKS.map((key) => ({ key, label: t(key) }))}
          action={
            <Link href={jobsList} className="btn btn--primary btn--lg drivers-cta">
              {t("cta")}
              <ArrowRight size={18} aria-hidden />
            </Link>
          }
          aside={
            specialties.length > 0 && (
              <nav className="drivers-specialties" aria-labelledby="drivers-specialties">
                <h2 id="drivers-specialties">{t("specialtiesTitle")}</h2>
                <ul>
                  {specialties.map((s) => {
                    const Icon = iconByName(s.icon);
                    return (
                      <li key={s.key}>
                        <Link href={s.href}>
                          <Icon size={18} strokeWidth={2} aria-hidden />
                          {s.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            )
          }
        />

        <div className="drivers-search">
          <SearchBox
            sectionPaths={sectionPaths}
            sectionKey={JOBS_SECTION}
            action={jobsList}
            panel={{ what: t("searchWhat"), whatHint: t("searchWhatHint"), where: t("searchWhere"), whereHint: t("searchWhereHint"), submit: t("searchSubmit") }}
            selects={
              transportOptions.length > 0
                ? [
                    {
                      param: transport.key,
                      label: t("searchTransport"),
                      icon: "briefcase",
                      anyLabel: t("searchTransportAny"),
                      options: transportOptions.map((o) => ({ value: o.value, label: o.label ?? o.value })),
                    },
                  ]
                : []
            }
          />
        </div>

        <nav className="kind-tiles drivers-tiles" aria-label={t("tilesLabel")}>
          {tiles.map((tile) => {
            const Icon = iconByName(tile.icon);
            return (
              <Link key={tile.key} href={tile.href} rel={tile.key === "all" ? undefined : "nofollow"} className="kind-tile">
                <Icon size={24} strokeWidth={1.8} aria-hidden />
                <span>{tile.label}</span>
              </Link>
            );
          })}
        </nav>

        {featured.length > 0 && (
          <section className="drivers-featured">
            <div className="section-head">
              <h2>{t("featuredTitle")}</h2>
              <Link href={jobsList} className="drivers-more">
                {t("featuredAll")}
                <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
            <div className="drivers-jobs">
              {featured.map((listing) => (
                <DriverJobCard key={listing.id} listing={listing} locale={locale} />
              ))}
            </div>
          </section>
        )}
      </div>

      <div className="container drivers">
        <section>
          <div className="section-head">
            <h2>{t("directionsTitle")}</h2>
            <span className="muted">{t("directionsCount", { count: directions.length })}</span>
          </div>
          <ul className="directions">
            {directions.map((d, i) => (
              <li key={d.code}>
                <Link href={d.href} className={i === 0 ? "direction direction--dark" : "direction"}>
                  <span className="direction-code">КМ {d.code}</span>
                  <span className="direction-title">
                    {d.title} {d.accent && <strong>{d.accent}</strong>}
                  </span>
                  <span className="direction-text">{d.text}</span>
                  <span className="direction-meta">
                    {d.meta}
                    <ArrowUpRight size={18} aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="section-title">{tApply("stepsTitle")}</h2>
          <Steps
            steps={[
              { icon: "request", title: tApply("step1Title"), text: tApply("step1Text") },
              { icon: "call", title: tApply("step2Title"), text: tApply("step2Text") },
              { icon: "documents", title: t("step3Title"), text: t("step3Text") },
              { icon: "truck", title: t("step4Title"), text: t("step4Text") },
            ]}
          />
        </section>

        <section className="apply apply--compact" id="apply">
          <div className="apply-intro">
            <span className="badge">{tApply("badge")}</span>
            <h2>{t("applyTitle")}</h2>
            <p className="apply-subtitle">{t("applySubtitle")}</p>
          </div>
          <ApplicationForm sectors={sectors} cities={cities} categoryId={conductorCe?.id} title={tApply("formTitle")} />
        </section>
      </div>
    </>
  );
}
