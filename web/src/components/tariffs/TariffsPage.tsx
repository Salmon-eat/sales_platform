import {
  ArrowRight,
  Award,
  Building2,
  Check,
  FileText,
  Megaphone,
  Rocket,
  Star,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import Link from "@/components/SiteLink";
import type { Locale } from "@/i18n/routing";
import { getTariffs, orFallback } from "@/lib/api";
import { localizedPath } from "@/lib/routes";
import {
  EMPTY_TARIFFS,
  formatMoney,
  offerMonths,
  paidAfterStart,
  plansOf,
  type Plan,
} from "@/lib/tariffs";

import { PlanButton } from "./PlanButton";

const PLAN_ICONS: Record<string, LucideIcon> = {
  basic: FileText,
  professional: Award,
  business: Building2,
};

/** "Тарифи Citobazar": the board's own plans and the paid promotion of an ad. */
export async function TariffsPage({ locale }: { locale: Locale }) {
  const [t, tariffs] = await Promise.all([
    getTranslations("tariffs"),
    orFallback(getTariffs(locale), EMPTY_TARIFFS),
  ]);
  const offer = tariffs.start_offer;
  const plans = plansOf(tariffs, "citobazar");
  const promotions = tariffs.promotions.filter(
    (promotion) => promotion.target === "listing",
  );
  const months = offer ? offerMonths(offer) : null;
  const until = offer?.ends_on
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: "long",
        timeZone: "Europe/Madrid",
      }).format(new Date(`${offer.ends_on}T12:00:00Z`))
    : null;

  const price = (plan: Plan) => {
    if (plan.price === null)
      return (
        <strong className="tariff__price tariff__price--text">
          {t("individual")}
        </strong>
      );
    return (
      <strong className="tariff__price">
        {formatMoney(plan.price, locale)}
        {plan.price > 0 && plan.period && (
          <small> / {t(`period_${plan.period}`)}</small>
        )}
      </strong>
    );
  };

  return (
    <div className="container tariffs-page">
      <h1 className="tariffs-page__title">{t("title")}</h1>

      {offer?.base_free && (
        <section className="tariffs-offer">
          <Megaphone size={34} aria-hidden />
          <div>
            <strong>
              {months ? t("offerMonths", { months }) : t("offerTitle")}
            </strong>
            <span>
              {[
                offer.paid_promotion ? t("offerPromotion") : null,
                until ? t("offerUntil", { date: until }) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </section>
      )}

      <div className="tariff-grid tariff-grid--3">
        {plans.map((plan) => {
          const Icon = PLAN_ICONS[plan.key] ?? Star;
          const free = plan.price === 0;
          return (
            <article
              key={plan.key}
              className={
                plan.highlighted ? "tariff tariff--featured" : "tariff"
              }
            >
              {paidAfterStart(plan, offer) && (
                <span className="tariff__chip">{t("afterStart")}</span>
              )}
              <Icon className="tariff__icon" size={34} aria-hidden />
              <h2 className="tariff__name">{plan.name}</h2>
              {price(plan)}
              {free && offer?.base_free && (
                <span className="tariff__note">{t("atStart")}</span>
              )}
              <ul className="tariff__features">
                {(plan.features.length
                  ? plan.features
                  : plan.max_ads
                    ? [t("maxAds", { count: plan.max_ads })]
                    : []
                ).map((feature) => (
                  <li key={feature}>
                    <Check size={16} aria-hidden />
                    {feature}
                  </li>
                ))}
              </ul>
              <PlanButton plan={plan} locale={locale} />
            </article>
          );
        })}
      </div>

      {promotions.length > 0 && (
        <section
          className="tariffs-promote"
          aria-labelledby="tariffs-promote-title"
        >
          <h2 id="tariffs-promote-title">{t("promotionTitle")}</h2>
          <ul className="tariff-strip">
            {promotions.map((promotion) => (
              <li key={promotion.key} title={promotion.name}>
                <Rocket size={24} aria-hidden />
                <span className="tariff-strip__text">
                  <strong>
                    {t("days", { count: promotion.days })} ·{" "}
                    {formatMoney(promotion.price, locale)}
                  </strong>
                  <small>{promotion.name}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link
        href={localizedPath(locale, { type: "agency", key: "proTariffs" })}
        className="tariffs-page__more"
      >
        {t("proLink")}
        <ArrowRight size={16} aria-hidden />
      </Link>
    </div>
  );
}
