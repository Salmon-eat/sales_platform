import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AuctionsSoon } from "@/components/auctions/AuctionsSoon";
import { StaticPage } from "@/components/content/StaticPage";
import { ListingPage, listingMetadata } from "@/components/listing/ListingPage";
import { ProPage } from "@/components/pro/ProPage";
import { ProTariffsPage } from "@/components/tariffs/ProTariffsPage";
import { TariffsPage } from "@/components/tariffs/TariffsPage";
import { ListPage, listMetadata } from "@/components/search/ListPage";
import { SearchAll, searchAllMetadata } from "@/components/search/SearchAll";
import { BlogList, blogMetadata, PostPage as BlogPost, postMetadata } from "@/components/blog/BlogPages";
import { CompanyCatalogue, companiesMetadata } from "@/components/companies/CompanyCatalogue";
import { CompanyPage, companyMetadata } from "@/components/companies/CompanyPage";
import { SellerPage, sellerMetadata } from "@/components/seller/SellerPage";
import { ServicePage, ServicesCatalog, servicesMetadata } from "@/components/services/ServicePages";
import { asLocale, type Locale } from "@/i18n/routing";
import { getTaxonomy, orFallback, resolvePath } from "@/lib/api";
import { newsletterView } from "@/lib/newsletter";
import { categoryPath } from "@/lib/taxonomy";
import { type AgencyKey, type AppRoute, localizedPath, prefixed, resolveSegments, safeNext } from "@/lib/routes";
import { href, pairsFromSearchParams, type RawSearchParams } from "@/lib/search-url";
import { DRIVERS_CATEGORY } from "@/lib/sections";
import { routeAlternates, routeRobots } from "@/lib/seo";
import type { ResolveOut } from "@/lib/types";

/**
 * Path resolver (spec §6). Static and agency pages are known to the web app; sections, sectors,
 * professions, features, locations and cards are resolved by GET /v1/resolve (slug history -> 301).
 */
type Props = {
  params: Promise<{ locale: string; segments: string[] }>;
  searchParams: Promise<RawSearchParams>;
};

type Target = { kind: "route"; locale: Locale; route: AppRoute } | { kind: "api"; locale: Locale; resolved: ResolveOut };

function queryString(sp: RawSearchParams): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) qs.append(key, v);
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

async function resolve({ params, searchParams }: Props): Promise<Target> {
  const { locale: raw, segments } = await params;
  const locale = asLocale(raw);
  const decoded = segments.map(decodeURIComponent);
  const local = resolveSegments(locale, decoded);
  if (local) {
    if (local.redirect) permanentRedirect(localizedPath(locale, local.route) + queryString(await searchParams));
    return { kind: "route", locale, route: local.route };
  }
  const resolved = await resolvePath(locale, decoded.join("/"));
  if (resolved.type === "not_found") notFound();
  if (resolved.type === "redirect" && resolved.redirect !== null) {
    permanentRedirect(prefixed(locale, resolved.redirect) + queryString(await searchParams));
  }
  return { kind: "api", locale, resolved };
}

const AGENCY_TITLES = {
  drivers: "drivers.title",
  pro: "proPage.metaTitle",
  auctions: "auctions.title",
  tariffs: "tariffs.metaTitle",
  proTariffs: "tariffs.proMetaTitle",
} as const satisfies Record<AgencyKey, string>;

async function routeTitle(locale: Locale, route: AppRoute): Promise<string> {
  const t = await getTranslations({ locale });
  if (route.type === "static") return t(`static.${route.key}`);
  if (route.type === "agency") return t(AGENCY_TITLES[route.key]);
  return t("meta.siteName");
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const target = await resolve(props);
  const { locale } = target;
  if (target.kind === "api") {
    const { resolved } = target;
    if (resolved.type === "listing") return listingMetadata(locale, resolved);
    if (resolved.type === "services" || resolved.type === "service") return servicesMetadata(locale, resolved);
    return listMetadata(locale, resolved, await props.searchParams);
  }
  if (target.route.type === "search") return searchAllMetadata(locale, await props.searchParams);
  if (target.route.type === "seller") return sellerMetadata(locale, target.route.id);
  if (target.route.type === "blog") return blogMetadata(locale);
  if (target.route.type === "post") return postMetadata(locale, target.route.slug);
  if (target.route.type === "companies") return companiesMetadata(locale);
  if (target.route.type === "company") return companyMetadata(locale, target.route.slug);
  const filtered = Object.keys(await props.searchParams).length > 0;
  return {
    title: await routeTitle(locale, target.route),
    alternates: routeAlternates(locale, target.route),
    robots: filtered ? { index: false, follow: true } : routeRobots(target.route),
  };
}

export default async function ResolvedPage(props: Props) {
  // the language comes from the URL, set before anything translates (never from a cookie or header)
  setRequestLocale(asLocale((await props.params).locale));
  const target = await resolve(props);
  const { locale } = target;

  if (target.kind === "api") {
    const { resolved } = target;
    if (resolved.type === "listing") return <ListingPage locale={locale} resolved={resolved} />;
    if (resolved.type === "services") return <ServicesCatalog locale={locale} resolved={resolved} />;
    if (resolved.type === "service") return <ServicePage locale={locale} resolved={resolved} />;
    return <ListPage locale={locale} resolved={resolved} searchParams={await props.searchParams} />;
  }

  const { route } = target;
  if (route.type === "search") return <SearchAll locale={locale} searchParams={await props.searchParams} />;
  if (route.type === "seller") return <SellerPage locale={locale} id={route.id} />;
  if (route.type === "blog") return <BlogList locale={locale} />;
  if (route.type === "post") return <BlogPost locale={locale} slug={route.slug} />;
  if (route.type === "companies") {
    return <CompanyCatalogue locale={locale} searchParams={await props.searchParams} />;
  }
  if (route.type === "company") return <CompanyPage locale={locale} slug={route.slug} />;
  if (route.type === "agency") {
    if (route.key === "pro") return <ProPage locale={locale} />;
    if (route.key === "auctions") return <AuctionsSoon locale={locale} />;
    if (route.key === "tariffs") return <TariffsPage locale={locale} />;
    if (route.key === "proTariffs") return <ProTariffsPage locale={locale} />;
    // the drivers' landing became the drivers' job search: the transport jobs with their filters (client's
    // spec, 2026-12-08); old links and the footer still lead here
    const taxonomy = await orFallback(getTaxonomy(locale), { sections: [] });
    const transport = categoryPath(taxonomy, locale, DRIVERS_CATEGORY);
    const target = transport ? prefixed(locale, transport) : localizedPath(locale, { type: "list", key: "work" });
    // an ad link (/go/<code>) lands here with its campaign tags; the applications made later need them
    const campaign = pairsFromSearchParams(await props.searchParams).filter(([k]) => k.startsWith("utm_"));
    redirect(href(target, campaign));
  }
  if (route.type === "static") {
    const query = await props.searchParams;
    const { tab, edit, next, d, need } = query;
    return (
      <StaticPage
        locale={locale}
        page={route.key}
        title={await routeTitle(locale, route)}
        tab={typeof tab === "string" ? tab : undefined}
        edit={typeof edit === "string" ? edit : undefined}
        next={safeNext(next)}
        direction={typeof d === "string" ? d : undefined}
        need={typeof need === "string" ? need : undefined}
        newsletter={route.key === "newsletter" ? newsletterView(query) : undefined}
      />
    );
  }
  notFound();
}
