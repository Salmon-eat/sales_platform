"use client";

import { ArrowRight, Camera, MapPin } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAdPrice, useCardBasics } from "@/components/home/card-basics";
import { SellerWord } from "@/components/home/SellerWord";
import { CompareToggle } from "@/components/saved/CompareToggle";
import { FavoriteButton } from "@/components/saved/FavoriteButton";
import type { Locale } from "@/i18n/routing";
import { iconByName } from "@/lib/category-icons";
import { ago } from "@/lib/listing-format";
import { sectionUi } from "@/lib/sections";
import type { ListingCard as Card } from "@/lib/types";

/** enough to tell one car from the next (fuel, gearbox, year...); the rest is on the ad's page */
const MAX_TAGS = 5;

/**
 * An ad in a section's list, in the usual classifieds layout: the photo on the left, the title with the
 * main facts under it, where and when at the bottom, the price on the right. Jobs keep their own card
 * (salary, "apply"); this one is for things, cars, flats, services.
 */
export function AdRow({ listing, locale, note }: { listing: Card; locale: Locale; note?: string }) {
  const ui = sectionUi(listing.section_key);
  if (ui.cardLook === "tile") return <TileCard listing={listing} locale={locale} note={note} />;
  if (ui.cardFacts) return <FactsRow listing={listing} locale={locale} note={note} />;
  return <PlainRow listing={listing} locale={locale} note={note} />;
}

function PlainRow({ listing, locale, note }: { listing: Card; locale: Locale; note?: string }) {
  const t = useTranslations("listing");
  const { href, place, viewed } = useCardBasics(listing, locale);
  const { money, per } = useAdPrice(listing, locale);
  const tags = (listing.tags ?? []).slice(0, MAX_TAGS);

  return (
    <article
      className={[
        "ad-row",
        viewed ? "ad-row--seen" : "",
        listing.highlighted ? "job-card--highlighted" : "",
        listing.promoted ? "job-card--top" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="ad-row__photo">
        {listing.photo ? (
          // the file is served by the site itself from /media
          <img src={listing.photo} alt="" loading="lazy" decoding="async" />
        ) : (
          <Camera size={24} aria-hidden />
        )}
      </div>
      <div className="ad-row__main">
        <h3 lang={listing.lang}>
          <Link href={href} className="listing-link">
            {listing.title}
          </Link>
          {listing.promoted && <span className="top-badge">{t("top")}</span>}
          {listing.is_urgent && <span className="urgent-badge">{t("urgent")}</span>}
          {!listing.is_translated && (
            <span className="lang-badge">{listing.lang === "uk" ? "UA" : listing.lang.toUpperCase()}</span>
          )}
        </h3>
        {tags.length > 0 && (
          <ul className="job-tags">
            {tags.map((tag) => (
              <li key={tag.key} className={`job-tag job-tag--${tag.kind}`}>
                {tag.label}
              </li>
            ))}
          </ul>
        )}
        <p className="ad-row__meta">
          <SellerWord listing={listing} />
          {[place, ago(listing.published_at, locale)].filter(Boolean).join(" · ")}
        </p>
        {note && <p className="listing-note">{note}</p>}
      </div>
      <div className="ad-row__side">
        <p className="ad-row__price">
          {money}
          {per && <small>{per}</small>}
        </p>
        <FavoriteButton id={listing.id} />
      </div>
    </article>
  );
}

/** on a home's card the chips under the facts: a few, like the client's page */
const MAX_CHIPS = 3;

/**
 * The facts a section's card shows with icons (SECTION_UI.cardFacts), in their words: a message
 * listing.facts.<key> when there is one ("2 hab."), else the tag's own words ("Diésel", "2019"). The
 * other tags, minus the ones the card hides, are left as chips.
 */
function useCardFacts(listing: Card) {
  const t = useTranslations("listing");
  const ui = sectionUi(listing.section_key);
  const factKeys = new Set((ui.cardFacts ?? []).map((f) => f.key));
  const hidden = new Set(ui.cardHides ?? []);
  const tags = listing.tags ?? [];
  const facts = (ui.cardFacts ?? []).flatMap((fact) => {
    const tag = tags.find((tg) => tg.key === fact.key);
    if (!tag?.value) return [];
    const key = `facts.${fact.key}` as "facts.rooms";
    const text = t.has(key) ? t(key, { value: tag.value, n: Number.parseInt(tag.value, 10) || 0 }) : tag.label;
    return [{ ...fact, text }];
  });
  const chips = tags.filter((tg) => !factKeys.has(tg.key) && !hidden.has(tg.key.split(".")[0]));
  return { facts, chips };
}

function FactList({ facts }: { facts: ReturnType<typeof useCardFacts>["facts"] }) {
  if (facts.length === 0) return null;
  return (
    <ul className="ad-facts">
      {facts.map((fact) => {
        const Icon = iconByName(fact.icon);
        return (
          <li key={fact.key}>
            <Icon size={16} aria-hidden />
            {fact.text}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The card of a section that names its main facts (SECTION_UI.cardFacts): "2 bed · 1 bath · 75 m²" with
 * icons next to the title, the price large under the place, a few features as chips, an arrow to open.
 */
function FactsRow({ listing, locale, note }: { listing: Card; locale: Locale; note?: string }) {
  const t = useTranslations("listing");
  const { href, place, viewed } = useCardBasics(listing, locale);
  const { money, per, perMetre } = useAdPrice(listing, locale);
  const { facts, chips: allChips } = useCardFacts(listing);
  const chips = allChips.slice(0, MAX_CHIPS);
  const featured = listing.promoted || listing.highlighted;

  return (
    <article className={["ad-row", "ad-row--facts", viewed ? "ad-row--seen" : "", featured ? "ad-row--featured" : ""].filter(Boolean).join(" ")}>
      <div className="ad-row__photo">
        {listing.photo ? <img src={listing.photo} alt="" loading="lazy" decoding="async" /> : <Camera size={24} aria-hidden />}
        <FavoriteButton id={listing.id} />
      </div>
      <div className="ad-row__body">
        <div className="ad-row__head">
          {featured && <span className="featured-badge">{t("featured")}</span>}
          <h3 lang={listing.lang}>
            <Link href={href} className="listing-link">
              {listing.title}
            </Link>
            {listing.is_urgent && <span className="urgent-badge">{t("urgent")}</span>}
          </h3>
        </div>
        {place && (
          <p className="ad-row__place">
            <MapPin size={14} aria-hidden />
            {place}
          </p>
        )}
        <FactList facts={facts} />
        <p className="ad-row__price">
          {money}
          {per && <small>{per}</small>}
          {perMetre && <small>{perMetre}</small>}
        </p>
        {chips.length > 0 && (
          <ul className="ad-chips">
            {chips.map((tag) => (
              <li key={tag.key}>{tag.label}</li>
            ))}
          </ul>
        )}
        {note && <p className="listing-note">{note}</p>}
      </div>
      <Link href={href} className="ad-row__go" aria-label={t("openAd")} tabIndex={-1}>
        <ArrowRight size={18} aria-hidden />
      </Link>
    </article>
  );
}

/**
 * An upright card for a grid (SECTION_UI.cardLook "tile"), the way car sites show them: the photo on
 * top with "featured" and the heart over it, then the title, the price, the facts with icons, where
 * and when.
 */
function TileCard({ listing, locale, note }: { listing: Card; locale: Locale; note?: string }) {
  const t = useTranslations("listing");
  const { href, place, viewed } = useCardBasics(listing, locale);
  const { money, per } = useAdPrice(listing, locale);
  const { facts } = useCardFacts(listing);
  const featured = listing.promoted || listing.highlighted;

  return (
    <article className={["ad-tile", viewed ? "ad-row--seen" : "", featured ? "ad-row--featured" : ""].filter(Boolean).join(" ")}>
      <div className="ad-tile__photo">
        {listing.photo ? <img src={listing.photo} alt="" loading="lazy" decoding="async" /> : <Camera size={32} aria-hidden />}
        {featured && <span className="featured-badge">{t("featured")}</span>}
        <FavoriteButton id={listing.id} />
      </div>
      <div className="ad-tile__body">
        <h3 lang={listing.lang}>
          <Link href={href} className="listing-link">
            {listing.title}
          </Link>
          {listing.is_urgent && <span className="urgent-badge">{t("urgent")}</span>}
        </h3>
        <p className="ad-tile__price">
          {money}
          {per && <small>{per}</small>}
        </p>
        <FactList facts={facts} />
        <p className="ad-tile__meta">
          {place && (
            <span>
              <MapPin size={14} aria-hidden />
              {place}
            </span>
          )}
          <span>{ago(listing.published_at, locale)}</span>
        </p>
        {note && <p className="listing-note">{note}</p>}
        {sectionUi(listing.section_key).compare && <CompareToggle id={listing.id} kind={listing.category.key} />}
      </div>
    </article>
  );
}
