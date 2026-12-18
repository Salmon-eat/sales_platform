import {
  ArrowRight,
  BadgeCheck,
  Building2,
  FileCheck2,
  Handshake,
  Target,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { EmployerRequestForm } from "@/components/content/EmployerRequestForm";
import type { Locale } from "@/i18n/routing";
import { getEmployerRequestOptions } from "@/lib/application-options";
import { localizedPath, PRO_REQUEST_ANCHOR } from "@/lib/routes";


const FEATURES = [
  { key: "featureSelection", icon: Users },
  { key: "featureVerified", icon: BadgeCheck },
  { key: "featureDocuments", icon: FileCheck2 },
  { key: "featureFast", icon: Handshake },
  { key: "featureTailored", icon: Target },
] as const satisfies readonly { key: string; icon: LucideIcon }[];
const COMPANY_POINTS = ["companies1", "companies2", "companies3", "companies4", "companies5"] as const;
const CANDIDATE_POINTS = ["candidates1", "candidates2", "candidates3", "candidates4"] as const;
const STEPS = ["step1", "step2", "step3", "step4"] as const;

type Photo = { name: string; widths: readonly [number, number]; sizes: string };
const HERO: Photo = { name: "hero", widths: [960, 1600], sizes: "100vw" };
const COMPANIES: Photo = { name: "companies", widths: [480, 800], sizes: "(max-width: 900px) 100vw, 25vw" };
const CANDIDATES: Photo = { name: "candidates", widths: [480, 800], sizes: "(max-width: 900px) 100vw, 25vw" };

function photoProps({ name, widths, sizes }: Photo) {
  return {
    src: `/pro/${name}-${widths[1]}.webp`,
    srcSet: widths.map((w) => `/pro/${name}-${w}.webp ${w}w`).join(", "),
    sizes,
    alt: "",
    decoding: "async" as const,
  };
}

function Wordmark() {
  return (
    <span className="pro-wordmark">
      CITOBAZAR <span className="pro-wordmark__pro">PRO</span>
    </span>
  );
}

/** The Citobazar PRO landing page: recruitment for companies, and the way in for people looking for work. */
export async function ProPage({ locale }: { locale: Locale }) {
  const [t, requestOptions] = await Promise.all([
    getTranslations("proPage"),
    getEmployerRequestOptions(locale),
  ]);
  const candidateForm = localizedPath(locale, { type: "static", key: "request" });

  return (
    <div className="pro-page">
      <section className="pro-hero">
        <img className="pro-hero__photo" {...photoProps(HERO)} fetchPriority="high" />
        <div className="container pro-hero__body">
          <Wordmark />
          <h1>{t.rich("title", { accent: (chunks) => <em>{chunks}</em> })}</h1>
          <p className="pro-hero__lead">{t("lead")}</p>
          <ul className="pro-hero__features">
            {FEATURES.map(({ key, icon: Icon }) => (
              <li key={key}>
                <Icon size={22} aria-hidden />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container">
        <div className="pro-audiences">
          <article className="pro-audience">
            <div className="pro-audience__body">
              <h2>
                <Building2 size={26} aria-hidden />
                {t("companiesTitle")}
              </h2>
              <ul className="pro-ticks">
                {COMPANY_POINTS.map((key) => (
                  <li key={key}>{t(key)}</li>
                ))}
              </ul>
              <a href={`#${PRO_REQUEST_ANCHOR}`} className="btn btn--primary btn--lg">
                {t("companiesButton")}
                <ArrowRight size={16} aria-hidden />
              </a>
            </div>
            <img className="pro-audience__photo" {...photoProps(COMPANIES)} loading="lazy" />
          </article>

          <article className="pro-audience">
            <div className="pro-audience__body">
              <h2>
                <Users size={26} aria-hidden />
                {t("candidatesTitle")}
              </h2>
              <ul className="pro-ticks">
                {CANDIDATE_POINTS.map((key) => (
                  <li key={key}>{t(key)}</li>
                ))}
              </ul>
              <Link href={candidateForm} className="btn btn--primary btn--lg">
                {t("candidatesButton")}
                <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
            <img className="pro-audience__photo" {...photoProps(CANDIDATES)} loading="lazy" />
          </article>
        </div>

        <section className="pro-steps" aria-labelledby="pro-steps-title">
          <h2 id="pro-steps-title">{t("howTitle")}</h2>
          <ol>
            {STEPS.map((key) => (
              <li key={key}>
                <strong>{t(key)}</strong>
                <span>{t(`${key}Text`)}</span>
              </li>
            ))}
          </ol>
        </section>

        <Link href={localizedPath(locale, { type: "agency", key: "proTariffs" })} className="tariffs-page__more">
          {t("pricesLink")}
          <ArrowRight size={16} aria-hidden />
        </Link>

        <section className="pro-partner">
          <Handshake className="pro-partner__icon" size={34} aria-hidden />
          <Wordmark />
          <div className="pro-partner__text">
            <strong>{t("partner")}</strong>
            <span>{t("sectors")}</span>
          </div>
        </section>

        <section id={PRO_REQUEST_ANCHOR} className="pro-request" aria-labelledby="pro-request-title">
          <h2 id="pro-request-title">{t("requestTitle")}</h2>
          <EmployerRequestForm options={requestOptions} />
        </section>
      </div>
    </div>
  );
}
