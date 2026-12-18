import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { EmployerRequestForm } from "@/components/content/EmployerRequestForm";
import Link from "@/components/SiteLink";
import type { Locale } from "@/i18n/routing";
import { getProvinces, getRequestDirections, getTaxonomy, orFallback } from "@/lib/api";
import { getEmployerRequestOptions } from "@/lib/application-options";
import { localizedPath } from "@/lib/routes";
import { pageListPath } from "@/lib/specialists";

import { RequestForm } from "./RequestForm";

type Props = { locale: Locale; direction?: string; need?: string };

/**
 * A direction's form of the Citobazar specialists (?d=motor), opened from the block of a section: what the
 * team does, the form, and the way back to the ads always at hand (the client's spec, §13). The staff
 * direction keeps the companies' own form.
 */
export async function SpecialistsPage({ locale, direction: key, need }: Props) {
  const [t, directions, taxonomy] = await Promise.all([
    getTranslations("specialists"),
    orFallback(getRequestDirections(), []),
    orFallback(getTaxonomy(locale), { sections: [] }),
  ]);
  const direction = directions.find((d) => d.key === key);
  if (!direction) {
    return (
      <div className="container static-page static-page--narrow">
        <p className="apply-card">{t("closed")}</p>
        <Link href={localizedPath(locale, { type: "static", key: "contact" })} className="btn btn--outline">
          {(await getTranslations("static"))("contact")}
        </Link>
      </div>
    );
  }
  const td = await getTranslations(`specialists.directions.${direction.key}` as "specialists.directions.realty");
  const back = pageListPath(taxonomy, locale, direction.page);
  const form =
    direction.key === "staff" ? (
      <EmployerRequestForm options={await getEmployerRequestOptions(locale)} />
    ) : (
      <RequestForm
        direction={direction}
        need={need}
        back={back}
        provinces={(await orFallback(getProvinces(locale), [])).flatMap((p) => (p.id ? [{ id: p.id, name: p.name }] : []))}
      />
    );
  return (
    <div className="container static-page static-page--narrow specialists-page">
      <Link href={back} className="specialists-page__back">
        <ArrowLeft size={16} aria-hidden />
        {t("back")}
      </Link>
      <p className="specialists-card__badge">{t("badge")}</p>
      <h1>{td("title")}</h1>
      <p className="specialists-page__lead">{td("lead")}</p>
      {form}
    </div>
  );
}
