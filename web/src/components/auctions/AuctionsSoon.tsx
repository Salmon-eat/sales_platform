import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";

const PHOTO_WIDTHS = [640, 1200] as const;

/** The auctions section is not open yet (client, 2026-12-14): its page says it is coming and leads home. */
export async function AuctionsSoon({ locale }: { locale: Locale }) {
  const t = await getTranslations("auctions");
  const tSite = await getTranslations("meta");
  const home = localizedPath(locale, { type: "home" });

  return (
    <div className="container static-page">
      <nav className="breadcrumbs">
        <Link href={home}>{tSite("siteName")}</Link>
        <span aria-hidden>›</span>
        <span>{t("title")}</span>
      </nav>
      <section className="auctions-soon">
        <img
          className="auctions-soon__photo"
          src={`/home/auctions-hall-${PHOTO_WIDTHS[1]}.webp`}
          srcSet={PHOTO_WIDTHS.map((w) => `/home/auctions-hall-${w}.webp ${w}w`).join(", ")}
          sizes="(max-width: 900px) 100vw, 860px"
          width={1200}
          height={675}
          alt=""
        />
        <span className="auctions-badge">{t("soon")}</span>
        <h1>{t("pageTitle")}</h1>
        <p>{t("pageText")}</p>
        <Link href={home} className="btn btn--primary btn--lg">
          {t("toHome")}
        </Link>
      </section>
    </div>
  );
}
