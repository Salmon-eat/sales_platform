import { Check } from "lucide-react";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { iconByName } from "@/lib/category-icons";

import { BANNER_PHONE_MAX, BANNER_WIDTHS, SECTION_BANNERS } from "./section-banners";

/** One tick of a banner: a plain promise, or a link when it names something to open. */
export type BannerTick = { key: string; label: string; href?: string; icon?: string };

type PhotoBannerProps = {
  /** the photos /banners/<photo>-wide-<w>.webp and /banners/<photo>-phone-<w>.webp */
  photo: string;
  /** what sits above the title: the section's name, a badge */
  head: ReactNode;
  title: ReactNode;
  /** the page heading when the banner is the page's own head; a promise (p) under a list's h1 */
  titleAs?: "h1" | "p";
  lead: string;
  ticks?: BannerTick[];
  /** a button under the ticks */
  action?: ReactNode;
  /** a card on the right of the words (under them on phones) */
  aside?: ReactNode;
  /** a modifier class for the page's own look */
  className?: string;
};

/** A tick's own picture (an orange outline icon) in place of the check mark. */
function TickIcon({ name }: { name: string }) {
  const Icon = iconByName(name);
  return <Icon className="section-banner__tick-icon" size={20} strokeWidth={2} aria-hidden />;
}

const srcSet = (photo: string, kind: keyof typeof BANNER_WIDTHS) =>
  BANNER_WIDTHS[kind].map((w) => `/banners/${photo}-${kind}-${w}.webp ${w}w`).join(", ");

/** A wide photo with a navy veil on the left and words over it; phones get a taller photo of their own. */
export function PhotoBanner({ photo, head, title, titleAs = "p", lead, ticks = [], action, aside, className }: PhotoBannerProps) {
  const wide = BANNER_WIDTHS.wide;
  const Title = titleAs;

  return (
    <section className={className ? `section-banner ${className}` : "section-banner"}>
      <picture>
        <source media={`(max-width: ${BANNER_PHONE_MAX}px)`} srcSet={srcSet(photo, "phone")} sizes="100vw" />
        <img
          className="section-banner__photo"
          src={`/banners/${photo}-wide-${wide[wide.length - 1]}.webp`}
          srcSet={srcSet(photo, "wide")}
          sizes="100vw"
          alt=""
          fetchPriority="high"
        />
      </picture>
      <div className="section-banner__body">
        {head}
        <Title className="section-banner__title">{title}</Title>
        <p className="section-banner__lead">{lead}</p>
        {ticks.length > 0 && (
          <ul className="section-banner__kinds">
            {ticks.map((tick) => {
              const content = (
                <>
                  {tick.icon ? <TickIcon name={tick.icon} /> : <Check size={14} strokeWidth={3} aria-hidden />}
                  {tick.label}
                </>
              );
              return <li key={tick.key}>{tick.href ? <Link href={tick.href}>{content}</Link> : <span>{content}</span>}</li>;
            })}
          </ul>
        )}
        {action}
      </div>
      {aside}
    </section>
  );
}

type Props = {
  sectionKey: string;
  sectionName: string;
  /** the section's categories (key = Spanish slug); the banner ticks the ones it lists, in its order */
  kinds: { key: string; name: string; href: string }[];
};

/** The photo head of a section: its name, a promise and its main kinds over a photo of the section. */
export async function SectionBanner({ sectionKey, sectionName, kinds }: Props) {
  const banner = SECTION_BANNERS[sectionKey];
  if (!banner) return null;
  const t = await getTranslations(`banners.${sectionKey}` as "banners.inmobiliaria");
  const Icon = banner.icon;
  const ticks: BannerTick[] = banner.ticks
    ? banner.ticks.map(({ key, icon }) => ({ key, label: t(`ticks.${key}` as "title"), icon }))
    : (banner.kinds ?? []).flatMap((key) => kinds.filter((kind) => kind.key === key).map((kind) => ({ key, label: kind.name, href: kind.href })));

  return (
    <div className="container">
      <PhotoBanner
        photo={banner.photo ?? sectionKey}
        className={`section-banner--${sectionKey}${banner.big ? " section-banner--big" : ""}`}
        head={
          <p className={banner.big ? "section-banner__name section-banner__name--badge" : "section-banner__name"}>
            <Icon size={26} strokeWidth={2.2} aria-hidden />
            {sectionName}
          </p>
        }
        // a promise, not the page heading: the h1 names what the list holds
        title={t.rich("title", {
          accent: (part) => <em>{part}</em>,
          line: (part) => <span className="section-banner__title-line">{part}</span>,
        })}
        lead={t("lead")}
        ticks={ticks}
      />
    </div>
  );
}
