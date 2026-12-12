import { getTranslations } from "next-intl/server";

import { CrawlLink as Link } from "@/components/CrawlLink";

/** The search itself failed (an overloaded or restarting server): "nothing found" would be a lie, so say
 * so and offer the same request again. */
export async function SearchUnavailable({ retryHref }: { retryHref: string }) {
  const t = await getTranslations("search");
  return (
    <div className="search-empty">
      <h2>{t("unavailableTitle")}</h2>
      <p className="muted">{t("unavailableHint")}</p>
      <Link href={retryHref} className="search-empty__link" prefetch={false}>
        {t("retry")}
      </Link>
    </div>
  );
}
