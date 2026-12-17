import { ArrowRight } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";

const PHOTO_WIDTHS = [800, 1600] as const;

/** The home page card announcing the auctions section; the whole card leads to its "coming soon" page. */
export async function AuctionsTeaser({ locale }: { locale: Locale }) {
  const t = await getTranslations("auctions");

  return (
    <Link href={localizedPath(locale, { type: "agency", key: "auctions" })} className="auctions-teaser">
      <img
        className="auctions-teaser__photo"
        src={`/home/auctions-teaser-${PHOTO_WIDTHS[1]}.webp`}
        srcSet={PHOTO_WIDTHS.map((w) => `/home/auctions-teaser-${w}.webp ${w}w`).join(", ")}
        sizes="(max-width: 1240px) 100vw, 1200px"
        width={1600}
        height={533}
        alt=""
        loading="lazy"
        decoding="async"
      />
      <span className="auctions-teaser__body">
        <span className="auctions-badge">{t("soon")}</span>
        <strong className="auctions-teaser__title">{t("teaserTitle")}</strong>
        <span className="auctions-teaser__text">{t("teaserText")}</span>
        <span className="auctions-teaser__more">
          {t("teaserMore")} <ArrowRight size={16} aria-hidden />
        </span>
      </span>
    </Link>
  );
}
