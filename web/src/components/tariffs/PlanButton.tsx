import { getTranslations } from "next-intl/server";

import Link from "@/components/SiteLink";
import type { Locale } from "@/i18n/routing";
import { type Plan, planButton } from "@/lib/tariffs";

/** A plan's button: a link, or "coming soon" while payments are not open. */
export async function PlanButton({
  plan,
  locale,
}: {
  plan: Plan;
  locale: Locale;
}) {
  const t = await getTranslations("tariffs");
  const button = planButton(plan, locale);
  // the filled (featured) PRO card turns its button white in tariffs.css
  const className = "btn btn--primary btn--block tariff__button";
  if (button.type === "soon") {
    return (
      <button type="button" className={`${className} tariff__soon`} disabled>
        {t("soon")}
      </button>
    );
  }
  return (
    <Link href={button.href} className={className}>
      {t(button.label)}
    </Link>
  );
}
