import { isJobsSection } from "@/lib/sections";
import { absoluteUrl } from "@/lib/seo";
import type { ListingDetail } from "@/lib/types";

/** schema.org units for "per hour / day / week / month". */
const UNIT: Record<string, string> = { hour: "HOUR", day: "DAY", week: "WEEK", month: "MONTH" };

const MAX_IMAGES = 5;

/** Plain paragraphs as HTML, which is what JobPosting.description expects. */
const asParagraphs = (parts: (string | null | undefined)[]) =>
  parts
    .filter(Boolean)
    .map((p) => `<p>${String(p).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`)
    .join("");

/** What search engines read about an open ad: a JobPosting for a vacancy, a Product with its Offer for
 * anything sold or let at a stated price, and nothing for an ad without one (a Product with no price is
 * not valid structured data). */
export function listingJsonLd(listing: ListingDetail, url: string): Record<string, unknown> | null {
  return isJobsSection(listing.section_key) ? jobPosting(listing, url) : product(listing, url);
}

function jobPosting(listing: ListingDetail, url: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: listing.title,
    description: asParagraphs([listing.description, listing.requirements, listing.conditions]),
    identifier: { "@type": "PropertyValue", name: "Citobazar", value: String(listing.id) },
    datePosted: listing.published_at,
    validThrough: listing.expires_at,
    employmentType: [
      ...(listing.schedule.includes("full") ? ["FULL_TIME"] : []),
      ...(listing.schedule.includes("part") || listing.schedule.includes("weekends") ? ["PART_TIME"] : []),
      ...(listing.contract === "temporal" || listing.contract === "fijo_discontinuo" ? ["TEMPORARY"] : []),
    ],
    hiringOrganization: {
      "@type": "Organization",
      name: listing.source === "agency" ? "Citobazar" : (listing.employer_name ?? "Citobazar"),
      sameAs: absoluteUrl("/"),
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressCountry: "ES",
        ...(listing.location ? { addressLocality: listing.location.name } : {}),
        ...(listing.province ? { addressRegion: listing.province.name } : {}),
      },
      ...(listing.lat !== null ? { geo: { "@type": "GeoCoordinates", latitude: listing.lat, longitude: listing.lon } } : {}),
    },
    ...(listing.location_scope === "spain_wide" ? { applicantLocationRequirements: { "@type": "Country", name: "ES" } } : {}),
    ...(listing.salary_period && (listing.salary_min ?? listing.salary_max) !== null
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: "EUR",
            value: {
              "@type": "QuantitativeValue",
              ...(listing.salary_min !== null ? { minValue: listing.salary_min } : {}),
              ...(listing.salary_max !== null ? { maxValue: listing.salary_max } : {}),
              unitText: UNIT[listing.salary_period],
            },
          },
        }
      : {}),
    directApply: true,
    url,
  };

}

function product(listing: ListingDetail, url: string): Record<string, unknown> | null {
  const free = listing.price_kind === "free";
  if (listing.price == null && !free) return null;
  const price = free ? 0 : listing.price;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: listing.title,
    description: listing.description,
    url,
    ...(listing.photos?.length ? { image: listing.photos.slice(0, MAX_IMAGES).map((p) => absoluteUrl(p.path)) } : {}),
    offers: {
      "@type": "Offer",
      url,
      price,
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
      ...(listing.price_period
        ? {
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price,
              priceCurrency: "EUR",
              unitText: UNIT[listing.price_period],
            },
          }
        : {}),
    },
  };
}
