"use client";

import { ArrowRight, MapPin, Truck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAdPrice, useCardBasics } from "@/components/home/card-basics";
import { FavoriteButton } from "@/components/saved/FavoriteButton";
import type { Locale } from "@/i18n/routing";
import type { ListingCard } from "@/lib/types";

/** enough to tell offers apart at a glance (routes, experience); the rest is on the job page */
const MAX_CHIPS = 2;

/** A driver's offer as the drivers page shows it: a photo, the title, the town, the salary and a few tags. */
export function DriverJobCard({ listing, locale }: { listing: ListingCard; locale: Locale }) {
  const t = useTranslations("drivers");
  const tListing = useTranslations("listing");
  const { href, place } = useCardBasics(listing, locale);
  const { money, per } = useAdPrice(listing, locale);
  const chips = [
    ...listing.tags.map((tag) => ({ key: tag.key, label: tag.label })),
    ...(listing.no_experience ? [{ key: "no_experience", label: tListing("noExperience") }] : []),
  ].slice(0, MAX_CHIPS);

  return (
    <article className="driver-job">
      <div className="driver-job__photo">
        {listing.photo ? <img src={listing.photo} alt="" loading="lazy" decoding="async" /> : <Truck size={40} aria-hidden />}
        {listing.promoted && <span className="driver-job__badge">{t("featuredBadge")}</span>}
        <FavoriteButton id={listing.id} />
      </div>
      <div className="driver-job__body">
        <h3>
          <Link href={href} className="listing-link">
            {listing.title}
          </Link>
        </h3>
        {place && (
          <p className="driver-job__place">
            <MapPin size={15} aria-hidden />
            {place}
          </p>
        )}
        <p className="driver-job__salary">
          {money}
          {per && <small>{per}</small>}
        </p>
        <div className="driver-job__foot">
          <ul className="driver-job__chips">
            {chips.map((chip) => (
              <li key={chip.key}>{chip.label}</li>
            ))}
          </ul>
          <span className="driver-job__go" aria-hidden>
            <ArrowRight size={18} />
          </span>
        </div>
      </div>
    </article>
  );
}
