import { Check } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BANNER_PHONE_MAX, BANNER_WIDTHS, SECTION_BANNERS } from "./section-banners";

type Props = {
  sectionKey: string;
  sectionName: string;
  /** the section's categories (key = Spanish slug); the banner ticks the ones it lists, in its order */
  kinds: { key: string; name: string; href: string }[];
};

const srcSet = (key: string, kind: keyof typeof BANNER_WIDTHS) =>
  BANNER_WIDTHS[kind].map((w) => `/banners/${key}-${kind}-${w}.webp ${w}w`).join(", ");

/** The photo head of a section: its name, a promise and its main kinds over a photo of the section. */
export async function SectionBanner({ sectionKey, sectionName, kinds }: Props) {
  const banner = SECTION_BANNERS[sectionKey];
  if (!banner) return null;
  const t = await getTranslations(`banners.${sectionKey}` as "banners.inmobiliaria");
  const Icon = banner.icon;
  const wide = BANNER_WIDTHS.wide;
  const ticked = banner.kinds.flatMap((key) => kinds.filter((kind) => kind.key === key));

  return (
    <div className="container">
      <section className="section-banner">
        <picture>
          <source media={`(max-width: ${BANNER_PHONE_MAX}px)`} srcSet={srcSet(sectionKey, "phone")} sizes="100vw" />
          <img
            className="section-banner__photo"
            src={`/banners/${sectionKey}-wide-${wide[wide.length - 1]}.webp`}
            srcSet={srcSet(sectionKey, "wide")}
            sizes="100vw"
            alt=""
            fetchPriority="high"
          />
        </picture>
        <div className="section-banner__body">
          <p className="section-banner__name">
            <Icon size={26} strokeWidth={2.2} aria-hidden />
            {sectionName}
          </p>
          {/* a promise, not the page heading: the h1 names what the list holds */}
          <p className="section-banner__title">{t.rich("title", { accent: (part) => <em>{part}</em> })}</p>
          <p className="section-banner__lead">{t("lead")}</p>
          {ticked.length > 0 && (
            <ul className="section-banner__kinds">
              {ticked.map((kind) => (
                <li key={kind.key}>
                  <Link href={kind.href}>
                    <Check size={14} strokeWidth={3} aria-hidden />
                    {kind.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
