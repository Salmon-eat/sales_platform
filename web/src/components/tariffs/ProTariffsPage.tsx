import {
  Briefcase,
  Check,
  FileText,
  Megaphone,
  Truck,
  UserRoundSearch,
  Users,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { getTariffs, orFallback } from "@/lib/api";
import {
  EMPTY_TARIFFS,
  formatMoney,
  plansOf,
  type ServiceItem,
  servicePrice,
} from "@/lib/tariffs";

import { PlanButton } from "./PlanButton";

const SERVICE_ICONS: Record<string, LucideIcon> = {
  drivers_hire: Truck,
  staff_hire: Users,
  executive_hire: UserRoundSearch,
  publication_management: FileText,
  ad_campaigns: Megaphone,
};

/** "Тарифи CITOBAZAR PRO": the team's plans for companies and autónomos, then its separate services. */
export async function ProTariffsPage({ locale }: { locale: Locale }) {
  const [t, tariffs] = await Promise.all([
    getTranslations("tariffs"),
    orFallback(getTariffs(locale), EMPTY_TARIFFS),
  ]);
  const plans = plansOf(tariffs, "pro");

  const priceOf = (service: ServiceItem) => {
    const price = servicePrice(service, locale);
    const unit =
      service.unit && service.unit !== "once"
        ? ` / ${t(`unit_${service.unit}`)}`
        : "";
    if (price.type === "onRequest") return t("onRequest");
    if (price.type === "range") return `${price.from}–${price.to}${unit}`;
    if (price.type === "from")
      return `${t("from", { amount: price.amount })}${unit}`;
    return `${price.amount}${unit}`;
  };

  return (
    <div className="container tariffs-page">
      <h1 className="tariffs-page__title">
        {t.rich("proTitle", {
          pro: (chunks) => <span className="pro-wordmark__pro">{chunks}</span>,
        })}
      </h1>
      <p className="tariffs-page__lead">{t("proLead")}</p>

      <div className="tariff-grid tariff-grid--4">
        {plans.map((plan) => (
          <article
            key={plan.key}
            className={
              plan.highlighted
                ? "tariff tariff--pro tariff--filled"
                : "tariff tariff--pro"
            }
          >
            <h2 className="tariff__name">{plan.name}</h2>
            <strong
              className={
                plan.price === null
                  ? "tariff__price tariff__price--text"
                  : "tariff__price"
              }
            >
              {plan.price === null ? (
                t("individual")
              ) : (
                <>
                  {formatMoney(plan.price, locale)}
                  {plan.period && (
                    <small> / {t(`period_${plan.period}`)}</small>
                  )}
                </>
              )}
            </strong>
            <ul className="tariff__features">
              {plan.features.map((feature) => (
                <li key={feature}>
                  <Check size={16} aria-hidden />
                  {feature}
                </li>
              ))}
            </ul>
            <PlanButton plan={plan} locale={locale} />
          </article>
        ))}
      </div>

      {tariffs.services.length > 0 && (
        <section
          className="tariffs-promote"
          aria-labelledby="tariffs-services-title"
        >
          <h2 id="tariffs-services-title">{t("servicesTitle")}</h2>
          <ul className="tariff-strip tariff-strip--services">
            {tariffs.services.map((service) => {
              const Icon = SERVICE_ICONS[service.key] ?? Briefcase;
              return (
                <li key={service.key}>
                  <Icon size={28} aria-hidden />
                  <span className="tariff-strip__text">
                    <strong>{service.name}</strong>
                    <small>{priceOf(service)}</small>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="tariffs-page__note">{t("servicesNote")}</p>
        </section>
      )}
    </div>
  );
}
