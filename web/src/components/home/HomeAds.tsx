import Link from "@/components/SiteLink";

import { AdCard } from "@/components/home/AdCard";
import type { Locale } from "@/i18n/routing";
import type { ListingCard } from "@/lib/types";

type Props = {
  title: string;
  /** a small tag next to the title, e.g. "Sponsored" for paid ads */
  label?: string;
  more?: { href: string; text: string };
  listings: ListingCard[];
  locale: Locale;
};

/** A titled row of ad cards on the home page. With no ads there is no block at all, not an empty frame. */
export function HomeAds({ title, label, more, listings, locale }: Props) {
  if (listings.length === 0) return null;

  return (
    <section className="home-block home-ads">
      <div className="home-block__head">
        <h2>
          {title}
          {label && <span className="home-ads__label">{label}</span>}
        </h2>
        {more && (
          <Link href={more.href} className="home-block__link">
            {more.text}
          </Link>
        )}
      </div>
      <ul className="ad-grid home-ads__list">
        {listings.map((listing) => (
          <li key={listing.id}>
            <AdCard listing={listing} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}
