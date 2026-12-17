import { Building2, CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/SiteLink";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { TrackListingView } from "@/components/Analytics";
import { ApplicationForm } from "@/components/apply/ApplicationForm";
import { AdRow } from "@/components/home/AdRow";
import { ListingCard } from "@/components/home/ListingCard";
import { PhotoGallery } from "@/components/listing/PhotoGallery";
import { QuickApply } from "@/components/listing/QuickApply";
import { ReportButton } from "@/components/listing/ReportButton";
import { ShareButton } from "@/components/listing/ShareButton";
import { RequestForm } from "@/components/listing/RequestForm";
import { SellerContact } from "@/components/listing/SellerContact";
import { AppliedNotice } from "@/components/saved/AppliedNotice";
import { FavoriteButton } from "@/components/saved/FavoriteButton";
import { asLocale, type Locale, LOCALE_LABELS } from "@/i18n/routing";
import { ApiError, getListingDetail } from "@/lib/api";
import { getApplicationOptions } from "@/lib/application-options";
import { listingJsonLd } from "@/lib/listing-jsonld";
import { formatEuro, formatPerMetre } from "@/lib/listing-format";
import { BASIS_KEY, PER_KEY } from "@/lib/salary";
import { isJobsSection, sellerKind } from "@/lib/sections";
import { localizedPath, loginPath, prefixed, sellerPath } from "@/lib/routes";
import { absoluteUrl, apiAlternates, jsonLd, localePathMeta } from "@/lib/seo";
import type { ListingDetail, PayPeriod, ResolveOut, SalaryBasis } from "@/lib/types";

type SalaryWord = (typeof PER_KEY)[PayPeriod] | (typeof BASIS_KEY)[SalaryBasis];

async function load(id: number, locale: Locale): Promise<ListingDetail> {
  try {
    return await getListingDetail(id, locale);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}

function place(listing: ListingDetail, spainWide: string): string {
  return listing.location_scope === "spain_wide" ? spainWide : (listing.location?.name ?? "");
}

/** "€1 800–2 200/month gross", "€120/trip net": the period and gross/net are always said. */
function salaryText(listing: ListingDetail, locale: Locale, t: (k: SalaryWord) => string) {
  const amount = listing.salary_min ?? listing.salary_max;
  if (amount === null) return null;
  const range = listing.salary_max && listing.salary_min && listing.salary_max !== listing.salary_min;
  const value = range ? `${formatEuro(listing.salary_min!, locale)}–${formatEuro(listing.salary_max!, locale).slice(1)}` : formatEuro(amount, locale);
  const suffix = t(PER_KEY[listing.salary_period ?? "month"]);
  const basis = listing.salary_basis ? ` ${t(BASIS_KEY[listing.salary_basis])}` : "";
  return `${value}${suffix}${basis}`;
}

export async function listingMetadata(locale: Locale, resolved: ResolveOut): Promise<Metadata> {
  const listing = await load(resolved.listing_id!, locale);
  const t = await getTranslations({ locale, namespace: "seo" });
  const tl = await getTranslations({ locale, namespace: "listing" });
  const tp = await getTranslations({ locale, namespace: "listingPage" });
  const where = place(listing, tp("spainWide"));
  const salary = salaryText(listing, locale, tl) ?? tl("salaryNone");
  return {
    title: t("listingTitle", { title: listing.title, where }),
    description: t("listingDescription", { title: listing.title, where, salary }).slice(0, 300),
    // indexed only in languages with a text and while open or closed < 30 days (spec §2, §6)
    alternates: resolved.indexable ? apiAlternates(locale, resolved.alternates) : { canonical: prefixed(locale, resolved.alternates[locale] ?? listing.path) },
    robots: resolved.indexable ? undefined : { index: false, follow: true },
    other: localePathMeta(resolved),
    openGraph: { title: listing.title, type: "article" },
  };
}

export async function ListingPage({ locale, resolved }: { locale: Locale; resolved: ResolveOut }) {
  const listing = await load(resolved.listing_id!, locale);
  const t = await getTranslations("listingPage");
  const tl = await getTranslations("listing");
  const ts = await getTranslations("search");
  const tsel = await getTranslations("seller");
  const options = await getApplicationOptions(locale);
  const closed = listing.state !== "active";
  // the API decides: a vacancy the agency handles gets the application form, everything else contacts
  const applies = listing.action === "apply";
  // a guest who wants to write or ask comes back to this ad after signing in
  const loginHref = loginPath(locale, prefixed(locale, listing.path));
  const chatsHref = `${localizedPath(locale, { type: "static", key: "account" })}?tab=chats`;
  // nothing to reach: the side box explains it, so there is no button that jumps to it
  const reachable = applies || listing.contact_ways.length > 0;
  const seller = sellerKind(listing);
  const jobs = isJobsSection(listing.section_key);
  const where = place(listing, t("spainWide"));
  const salary = salaryText(listing, locale, tl);
  // outside jobs the number people look for is the price, not a salary
  const price =
    listing.price_kind === "free"
      ? tl("priceFree")
      : listing.price != null
        ? `${formatEuro(listing.price, locale)}${listing.price_period ? tl(PER_KEY[listing.price_period]) : ""}`
        : listing.price_kind === "negotiable"
          ? tl("priceAsk")
          : null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Madrid" });
  // "5 places", "start 1 October", "3 months": set by the manager in the "Hiring" block
  const facts = [
    listing.vacancies && { label: t("vacancies"), value: String(listing.vacancies) },
    listing.start_date && { label: t("startDate"), value: date.format(new Date(`${listing.start_date}T12:00:00`)) },
    listing.duration_months && { label: t("duration"), value: t("months", { count: listing.duration_months }) },
  ].filter((f): f is { label: string; value: string } => Boolean(f));
  const [sector, profession] = listing.category_path.length === 2 ? listing.category_path : [listing.category_path[0], null];

  const sectionPath = prefixed(locale, listing.section_slug);
  const crumbs = [
    { name: "Citobazar", href: localizedPath(locale, { type: "home" }) },
    { name: listing.section_name, href: sectionPath },
    { name: sector.name, href: `${sectionPath}/${sector.slug}` },
    ...(profession ? [{ name: profession.name, href: `${sectionPath}/${sector.slug}/${profession.slug}` }] : []),
    ...(listing.location
      ? [{ name: listing.location.name, href: `${sectionPath}/${sector.slug}${profession ? `/${profession.slug}` : ""}/${listing.location.slug}` }]
      : []),
  ];
  const url = absoluteUrl(prefixed(locale, listing.path));

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          ...(closed ? [] : [listingJsonLd(listing, url)].filter((item) => item !== null)),
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: absoluteUrl(c.href) })),
          },
        ])}
      />
      <section className="page-hero listing-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="breadcrumbs">
            {crumbs.map((c, i) => (
              <span key={c.href} className="crumb">
                {i > 0 && <span aria-hidden>›</span>}
                <Link href={c.href}>{c.name}</Link>
              </span>
            ))}
          </nav>
          <h1 lang={listing.lang === "uk" ? "uk" : listing.lang}>{listing.title}</h1>
          <div className="listing-hero-meta">
            <span>
              <Building2 size={15} aria-hidden /> {listing.source === "agency" ? tl("agencyName") : (listing.employer_name ?? "—")}
            </span>
            <span>
              <MapPin size={15} aria-hidden /> {where}
              {listing.province && listing.location && listing.province.name !== listing.location.name && `, ${listing.province.name}`}
            </span>
            {listing.published_at && (
              <span>
                <CalendarDays size={15} aria-hidden /> {t("published", { date: date.format(new Date(listing.published_at)) })}
              </span>
            )}
            <FavoriteButton id={listing.id} withLabel />
            <ShareButton title={listing.title} />
          </div>
          {/* narrow screens: the form is below the description, this takes the person there */}
          {!closed && reachable && (
            <a href="#apply" className="btn btn--primary btn--lg listing-apply-jump">
              {applies ? tl("apply") : tsel("contactJump")}
            </a>
          )}
        </div>
      </section>

      <div className="container listing-layout">
        <article className="listing-main">
          {closed && (
            <div className="notice notice--closed" role="status">
              <strong>{t("closedTitle")}</strong> {t("closedText")}
            </div>
          )}
          {!listing.is_translated && (
            <p className="notice">{t("originalText", { lang: LOCALE_LABELS[asLocale(listing.lang)] })}</p>
          )}

          {listing.photos?.length > 0 && <PhotoGallery photos={listing.photos} alt={listing.title} />}

          <div className="listing-facts">
            <div className="listing-salary-big">
              {salary ?? price ?? <span className="job-card-nosalary">{tl("salaryNone")}</span>}
              {listing.salary_period && listing.salary_period !== "month" && listing.salary_monthly_min && (
                <small>{t("perMonth", { amount: formatEuro(listing.salary_monthly_min, locale) })}</small>
              )}
              {listing.price_per_m2 != null ? <small>{formatPerMetre(listing.price_per_m2, locale)}</small> : null}
            </div>
            <ul className="tag-list">
              {listing.is_urgent && <li className="tag-pill tag-pill--accent">{tl("urgent")}</li>}
              {seller ? (
                <li className="tag-pill">{ts(`seller_${seller}`)}</li>
              ) : (
                listing.source === "employer" && <li className="tag-pill">{t("directEmployer")}</li>
              )}
              {listing.housing && <li className="tag-pill tag-pill--ok">{ts("housing")}</li>}
              {listing.no_language && <li className="tag-pill">{ts("no_language")}</li>}
              {listing.no_experience && <li className="tag-pill">{ts("no_experience")}</li>}
              {listing.schedule.map((s) => (
                <li key={s} className="tag-pill">
                  {ts(`schedule_${s}` as "schedule_full")}
                </li>
              ))}
              {listing.contract && <li className="tag-pill">{ts(`contract_${listing.contract}` as "contract_temporal")}</li>}
            </ul>
            {(facts.length > 0 || listing.attributes.length > 0) && (
              <dl className="attr-grid">
                {/* hiring details, then section tags, then the profession's own attributes */}
                {facts.map((f) => (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
                {[...listing.attributes].sort((a, b) => Number(a.group === "category") - Number(b.group === "category")).map((a) => (
                  <div key={a.key}>
                    <dt>{a.label}</dt>
                    <dd>{a.values.length ? a.values.join(", ") : "✓"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {[
            ["description", listing.description],
            ["requirements", listing.requirements],
            ["conditions", listing.conditions],
          ].map(([key, text]) =>
            text ? (
              <section key={key} className="listing-text">
                <h2>{t(key as "description")}</h2>
                <p>{text}</p>
              </section>
            ) : null,
          )}
        </article>

        <aside className="listing-aside" id="apply">
          {!closed && !applies && (
            <>
              <TrackListingView listingId={listing.id} />
              {listing.seller && (
                <p className="seller-line">
                  <Link href={sellerPath(locale, listing.seller.id)} className="text-link">
                    {listing.seller.name}
                  </Link>
                  {listing.seller.rating !== null ? (
                    <span className="muted small">
                      {" ★ "}
                      {listing.seller.rating.toFixed(1)} ·{" "}
                      {tsel("reviewsCount", { count: listing.seller.reviews_count })}
                    </span>
                  ) : (
                    <span className="muted small"> · {tsel("noReviews")}</span>
                  )}
                </p>
              )}
              <SellerContact
                listingId={listing.id}
                ways={listing.contact_ways}
                agencyHref={localizedPath(locale, { type: "static", key: "contact" })}
                loginHref={loginHref}
                chatsHref={chatsHref}
              />
              {listing.request_action && (
                <RequestForm
                  listingId={listing.id}
                  action={listing.request_action}
                  loginHref={loginHref}
                  chatsHref={chatsHref}
                />
              )}
            </>
          )}
          {!closed && applies && (
            <>
              <AppliedNotice id={listing.id} />
              <TrackListingView listingId={listing.id} />
              {/* a CV already in the account: one press instead of the whole form (loaded in the browser) */}
              <QuickApply listingId={listing.id} cvRequired={listing.cv_required} accountHref={localizedPath(locale, { type: "static", key: "account" })} />
              <ApplicationForm
                sectors={options.sectors}
                cities={options.cities}
                listingId={listing.id}
                questions={listing.questions ?? []}
                cvRequired={listing.cv_required}
                title={t("applyTitle")}
              />
              <p className="muted small">{t("applyText")}</p>
            </>
          )}
          {!closed && <ReportButton listingId={listing.id} />}
        </aside>
      </div>

      {listing.similar.length > 0 && (
        <section className="container similar">
          {/* the same cards as the section's own list: a vacancy card only for vacancies */}
          <h2>{t(jobs ? "similar" : "similarAds")}</h2>
          <ul className="listing-grid">
            {listing.similar.map((s) => (
              <li key={s.id}>{jobs ? <ListingCard listing={s} locale={locale} /> : <AdRow listing={s} locale={locale} />}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

