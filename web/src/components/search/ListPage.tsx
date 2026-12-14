import { X } from "lucide-react";
import type { Metadata } from "next";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { notFound, permanentRedirect, redirect, unstable_rethrow } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { TrackSearch } from "@/components/Analytics";
import { ApplicationForm } from "@/components/apply/ApplicationForm";
import { AdRow } from "@/components/home/AdRow";
import { ListingCard } from "@/components/home/ListingCard";
import { CompareBar } from "@/components/saved/CompareBar";
import type { Locale } from "@/i18n/routing";
import { SaveSearchButton } from "@/components/search/SaveSearchButton";
import { KindDirections } from "@/components/search/KindDirections";
import { KindTiles } from "@/components/search/KindTiles";
import { SectionBanner } from "@/components/search/SectionBanner";
import { ApiError, getTaxonomy, isBusy, orFallback, resolvePath, searchListings } from "@/lib/api";
import { getApplicationOptions } from "@/lib/application-options";
import { KINDS_PARAM, type ListedKinds, listedKindLinks } from "@/lib/kind-choice";
import { chosenDirection, listMixesKinds, pageKinds, sectionHref } from "@/lib/kind-directions";
import { clearAllHref, FEATURE_SLUGS, type Linker, type ListState, listPath, makeLinker, pathFilters } from "@/lib/list-url";
import { LIST_ITEMS_MARK, LIST_PAGE_MARK } from "@/lib/navigation-pending";
import { LIST_PAGES, localizedPath, loginPath, prefixed } from "@/lib/routes";
import {
  get,
  type Pairs,
  pairsFromSearchParams,
  parsePairs,
  type RawSearchParams,
  samePairs,
  setParam,
  sortPairs,
} from "@/lib/search-url";
import { formatFilterNumber } from "@/lib/listing-format";
import { categoryPageKey, clearKeepsCategory, isJobsSection, offeredKinds, sectionUi } from "@/lib/sections";
import { absoluteUrl, apiAlternates, jsonLd, localePathMeta } from "@/lib/seo";
import { categoryKey, sectionFieldsOf } from "@/lib/taxonomy";
import type { ResolveOut, SearchResponse } from "@/lib/types";

import { FiltersPanel } from "./FiltersPanel";
import { ResultsView, ViewSwitch } from "./ViewSwitch";
import { FiltersSheet } from "./FiltersSheet";
import { headFormFields, headSelects } from "./head-search";
import { HeadForm } from "./HeadForm";
import { LinkSelect } from "./LinkSelect";
import { NearMe } from "./NearMe";
import { QuickFilters } from "./QuickFilters";
import { SearchBox } from "./SearchBox";
import { SearchUnavailable } from "./SearchUnavailable";
import { SectionRail } from "./SectionRail";

// yes/no filters: the chip says the filter's own name
const SWITCH_CHIP_KEYS = ["no_language", "no_experience", "no_cv", "rated", "urgent"];
const TIER2_CHIP_KEYS = [...SWITCH_CHIP_KEYS, "salary_min", "schedule", "contract", "seller", "posted", "radius"];

function stateOf(resolved: ResolveOut): ListState {
  return {
    section: resolved.section!,
    sector: resolved.sector,
    profession: resolved.profession,
    feature: resolved.feature,
    location: resolved.location?.slug ?? null,
  };
}

async function load(locale: Locale, resolved: ResolveOut, searchParams: RawSearchParams, revalidate: number | false = false) {
  const state = stateOf(resolved);
  const current = pairsFromSearchParams(searchParams);
  const api: Pairs = current.filter(([k]) => k !== "housing" && k !== "category" && k !== "location" && !k.startsWith("utm_"));
  const category = resolved.profession?.slug ?? resolved.sector?.slug;
  if (category) api.push(["category", category]);
  // a town still in the query (from a search box) is about to move into the path; the API needs it now,
  // or it drops the radius around it from the canonical query and the redirect loses it
  const location = resolved.location?.slug ?? get(current, "location");
  if (location) api.push(["location", location]);
  api.push(...pathFilters(resolved.feature));
  const data = await searchListings(locale, resolved.section!.key, api, revalidate).catch((error: unknown) => {
    // a cached address may still name a section the board has since removed: that page is gone, not broken
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  // housing is expressed by the path segment, not the query
  const canonical = sortPairs(parsePairs(data.canonical_query).filter(([k]) => !(resolved.feature && k === "housing")));
  return { state, current, data, canonical };
}

async function names(locale: Locale, resolved: ResolveOut) {
  const t = await getTranslations({ locale, namespace: "seo" });
  const base = resolved.profession?.name ?? resolved.sector?.name ?? resolved.section!.name;
  const what = resolved.feature ? t("withHousing", { what: base }) : base;
  const loc = resolved.location;
  const where = !loc ? t("whereSpain") : loc.level === "provincia" ? t("province", { name: loc.name }) : loc.name;
  return { what, where, t };
}

export async function listMetadata(locale: Locale, resolved: ResolveOut, searchParams: RawSearchParams): Promise<Metadata> {
  const loaded = await load(locale, resolved, searchParams).catch((error: unknown) => {
    if (isBusy(error)) return null;
    throw error;
  });
  const { what, where, t } = await names(locale, resolved);
  // the search failed for now (busy server): a plain title, and nothing for search engines to keep
  if (!loaded) return { title: what, robots: { index: false, follow: false } };
  const { data, canonical } = loaded;
  const page = Number(get(canonical, "page") ?? 1);
  // spec §6: query filters -> noindex, follow + canonical without query; page=2+ -> self canonical, indexed
  const filtered = canonical.some(([k]) => k !== "page");
  const indexable = resolved.indexable && !filtered;
  const title = resolved.title_override ?? t("title", { what, where, count: data.total });
  return {
    title: page > 1 ? `${title} · ${page}` : title,
    description: resolved.description_override ?? t("description", { what, where, count: data.total }),
    alternates: indexable ? apiAlternates(locale, resolved.alternates, page > 1 ? `?page=${page}` : "") : apiAlternates(locale, { [locale]: resolved.alternates[locale] }),
    robots: indexable ? undefined : { index: false, follow: true },
    other: localePathMeta(resolved),
  };
}

export async function ListPage({
  locale,
  resolved,
  searchParams,
}: {
  locale: Locale;
  resolved: ResolveOut;
  searchParams: RawSearchParams;
}) {
  // independent: asked at once, not one after another
  const [t, loaded] = await Promise.all([
    getTranslations("search"),
    load(locale, resolved, searchParams).catch((error: unknown) => {
      if (isBusy(error)) return null;
      throw error;
    }),
  ]);
  if (!loaded) {
    // the same address again: the path and the query the visitor asked for
    const retry = withQueryString(listPath(locale, stateOf(resolved)), pairsFromSearchParams(searchParams));
    return (
      <div className="container">
        <SearchUnavailable retryHref={retry} />
      </div>
    );
  }
  const { state, data, canonical } = loaded;
  // ad tags (utm_*) survive the canonical redirects: the site tracker reads them on the landing page
  const utm = loaded.current.filter(([k]) => k.startsWith("utm_"));
  const current = loaded.current.filter(([k]) => !k.startsWith("utm_"));
  const withQuery = (target: string, pairs: Pairs) => withQueryString(target, [...pairs, ...utm]);
  const link = makeLinker(locale, state);
  const path = listPath(locale, state);

  // stage-3 links (?category=&location=) and a query understood as profession + city -> path (spec §7)
  const legacy = [get(current, "category"), get(current, "location")].filter(Boolean);
  if (legacy.length || get(current, "housing")) {
    const housing = state.feature || get(current, "housing") ? FEATURE_SLUGS.housing[locale] : null;
    // sector/profession order is fixed by the resolver (a profession without its sector -> 301)
    const segments = [
      state.section.slug,
      state.sector?.slug,
      state.profession?.slug,
      get(current, "category"),
      housing,
      state.location ?? get(current, "location"),
    ];
    // a profession from the query has no sector yet: resolve once so the client gets a single 301
    let target = segments.filter(Boolean).join("/");
    const checked = await resolvePath(locale, target).catch(() => null);
    if (checked?.type === "redirect" && checked.redirect) target = checked.redirect;
    const moved = ["housing", "category", "location", ...(get(current, "category") ? [KINDS_PARAM] : [])];
    permanentRedirect(withQuery(prefixed(locale, target), canonical.filter(([k]) => !moved.includes(k))));
  }
  // a kind is not moved into the path while kinds are chosen together (the others would be lost); a town is
  if (data.understood?.complete && !state.sector && !state.location && !(data.understood.category && get(canonical, KINDS_PARAM))) {
    const segments = [state.section.slug, data.understood.category?.slug, data.understood.location?.slug].filter(Boolean);
    redirect(withQuery(prefixed(locale, segments.join("/")), setParam(canonical, "q", null)));
  }
  if (!samePairs(current, canonical)) permanentRedirect(withQuery(path, canonical));

  const { what, where } = await names(locale, resolved);
  const tSeo = await getTranslations("seo");
  const heading = tSeo("titleNoCount", { what, where });
  const q = get(canonical, "q");
  const taxonomy = await orFallback(getTaxonomy(locale), { sections: [] });
  const sectionPaths = Object.fromEntries(taxonomy.sections.map((s) => [s.key, prefixed(locale, s.slug)]));
  const categories = taxonomy.sections.find((s) => s.key === state.section.key)?.categories ?? [];
  const kinds = categories.map((c) => ({
    key: categoryKey(c),
    name: c.name,
    href: prefixed(locale, `${state.section.slug}/${c.slug}`),
  }));

  // a section with its own head search (real estate): the search sits under the banner, the count of
  // results is the page's heading and the right column has the section's panels
  const ui = sectionUi(state.section.key);
  // a category with a page of its own look (the advisers' catalogue) has its own banner, search and tiles
  // (its kinds inside); the filters, cards and sorting below stay the section's
  const categoryPage = categoryPageKey(state.section.key, state.sector?.key);
  const pageKey = categoryPage ?? state.section.key;
  const headUi = sectionUi(pageKey);
  const tileCategories = offeredKinds(categoryPage ? (categories.find((c) => c.slug === state.sector?.slug)?.children ?? []) : categories);
  const headParams = new Set<string>(headUi.headSearch?.selects.map((s) => s.param) ?? []);
  const picksKind = Boolean(headUi.headSearch?.selects.some((s) => s.param === "category"));
  const searchBox = (selects: Parameters<typeof SearchBox>[0]["selects"] = [], panel?: Parameters<typeof SearchBox>[0]["panel"]) => (
    <SearchBox
      // starts afresh only when what it shows changes (the words, its drop-downs): a filter changed on the
      // left must not leave a stale drop-down, and a new sort must not wipe words typed but not yet sent
      key={withQueryString(path, canonical.filter(([k]) => k === "q" || headParams.has(k)))}
      sectionPaths={sectionPaths}
      sectionKey={state.section.key}
      // the head search picks the category itself, so it starts from the section; a category page
      // searches inside its category, from the category itself when its search picks the kind (drivers)
      action={link(
        panel && !categoryPage
          ? { sector: null, location: null }
          : panel && picksKind
            ? { profession: null, location: null }
            : { location: null },
      )}
      keep={canonical.filter(([k]) => k !== "q" && k !== "page")}
      initialQuery={q ?? ""}
      // a word recognised as a profession became a path: the box shows it again
      categoryName={panel ? "" : (state.profession?.name ?? state.sector?.name ?? "")}
      initialPlace={resolved.location?.level === "municipio" ? resolved.location : null}
      selects={selects}
      panel={panel}
      placeCategory={state.profession?.slug ?? state.sector?.slug ?? null}
    />
  );
  let headSearch: ReactNode = null;
  let countTitle: string | undefined;
  const tb = await getTranslations(`banners.${pageKey}` as "banners.asesoria");
  // a form for some kinds only (Motor's car search) stands in for the head search while one of them is shown
  const formKinds = headUi.headForm?.kinds;
  const shownAlone = pageKinds(state, canonical);
  const formShown = Boolean(headUi.headForm) && (!formKinds || (shownAlone.length === 1 && formKinds.includes(shownAlone[0])));
  if (headUi.headForm && formShown) {
    const { category: formCategory, fields } = headUi.headForm;
    // the form searches the category on show (Motos: motorbike makes); the section's page, its default one
    const target =
      (state.sector && categories.find((c) => c.slug === state.sector?.slug)) ||
      categories.find((c) => categoryKey(c) === formCategory);
    const section = taxonomy.sections.find((s) => s.key === state.section.key);
    const tAll = await getTranslations();
    // the form's own fields: on a search they are taken from the form; every other filter is kept
    // several kinds chosen together: the form searches the section and keeps them; else its one category
    const several = Boolean(get(canonical, KINDS_PARAM));
    const formParams = new Set<string>([...fields.map((f) => (f.look === "place" ? "location" : f.param)), ...(several ? [] : [KINDS_PARAM])]);
    headSearch = target && (
      <HeadForm
        // the filters live in the query: a new query ("clear filters") starts the form afresh
        key={withQueryString(path, canonical)}
        fields={headFormFields(fields, {
          // the section's page filters by the section's fields only: a car make would be dropped there
          attributes: several ? (section?.attributes ?? []) : [...sectionFieldsOf(section?.attributes ?? [], target), ...(target.attributes ?? [])],
          pairs: canonical,
          place: resolved.location,
          words: { price: t("price"), place: t("panelWhere"), placeHint: t("placeHint"), from: t("rangeFrom"), upTo: t("rangeTo") },
          label: (key) => tAll(key as "search.price"),
        })}
        action={prefixed(locale, several ? state.section.slug : `${state.section.slug}/${target.slug}`)}
        keep={canonical.filter(([k]) => k !== "page" && !formParams.has(k))}
        clearHref={clearAllHref(link, clearKeepsCategory(state.section.key, categoryPage))}
        placeScope={{ section: state.section.key, category: target.slug }}
        anyLabel={t("anyValue")}
        submit={tb("submit")}
        clear={t("clearFilters")}
      />
    );
  } else if (headUi.headSearch) {
    headSearch = searchBox(
      headSelects(headUi.headSearch.selects, {
        // a category page picks among its own kinds (the drivers' specialities)
        categories: categoryPage ? tileCategories : categories,
        data,
        pairs: canonical,
        sectorSlug: (categoryPage ? state.profession?.slug : state.sector?.slug) ?? null,
        words: { kind: tb("kind"), price: t("price"), anyKind: t("anyKind"), anyValue: t("anyValue"), from: t("rangeFrom"), upTo: t("rangeTo") },
      }),
      {
        what: t("panelWhat"),
        // a page's own question ("What paperwork do you need?"), else the section's examples
        ...(tb.has("hint") ? { whatHint: tb("hint") } : {}),
        where: t("panelWhere"),
        whereHint: t("panelWhereHint"),
        submit: tb("submit"),
        ...(headUi.headSearch.advanced ? { advanced: t("advancedFilters") } : {}),
      },
    );
  }
  if (headSearch) {
    // a category page keeps its name in the heading ("Houses in Spain: 12 properties", "Used cars in Spain")
    countTitle = state.sector
      ? tb("countWhat", { what: heading, name: state.sector.name, where, count: data.total })
      : resolved.location
        ? tb("countIn", { count: data.total, where })
        : tb("countSpain", { count: data.total });
  }

  const crumbs = [
    { name: "Citobazar", href: localizedPath(locale, { type: "home" }) },
    { name: state.section.name, href: link({ sector: null, feature: null, location: null }) },
    ...(state.sector ? [{ name: state.sector.name, href: link({ profession: null, feature: null, location: null }) }] : []),
    ...(state.profession ? [{ name: state.profession.name, href: link({ feature: null, location: null }) }] : []),
    ...(resolved.location ? [{ name: resolved.location.name, href: link({}) }] : []),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: absoluteUrl(c.href) })),
          },
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            numberOfItems: data.total,
            itemListElement: data.items.map((item, i) => ({
              "@type": "ListItem",
              position: (data.page - 1) * data.per_page + i + 1,
              url: absoluteUrl(prefixed(locale, item.path)),
              name: item.title,
            })),
          },
        ])}
      />
      <section className="search-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="breadcrumbs">
            {crumbs.slice(0, -1).map((c) => (
              <span key={c.href} className="crumb">
                <Link href={c.href}>{c.name}</Link>
                <span aria-hidden>›</span>
              </span>
            ))}
            <span>{crumbs[crumbs.length - 1].name}</span>
          </nav>
        </div>
      </section>
      <SectionBanner sectionKey={pageKey} sectionName={categoryPage ? state.sector!.name : state.section.name} kinds={kinds} />
      {headSearch && <div className="container section-search">{headSearch}</div>}
      {headUi.directions ? (
        <KindDirections uiKey={pageKey} categories={tileCategories} data={data} pairs={canonical} state={state} link={link} />
      ) : (
        <KindTiles
          uiKey={pageKey}
          categories={tileCategories}
          level={categoryPage ? "profession" : "sector"}
          data={data}
          pairs={canonical}
          state={state}
          link={link}
        />
      )}

      <Catalog
        locale={locale}
        data={data}
        canonical={canonical}
        state={state}
        path={path}
        countTitle={countTitle}
        uiKey={pageKey}
        rail={ui.rail ? <SectionRail sectionKey={state.section.key} locale={locale} /> : undefined}
        head={
          <>
            {!headSearch && searchBox()}
            {!countTitle && <h1>{heading}</h1>}
            <SaveSearchButton
              title={heading}
              sectionKey={state.section.key}
              categorySlug={state.profession?.slug ?? state.sector?.slug ?? null}
              locationSlug={state.location}
              params={Object.fromEntries(canonical)}
              loginHref={loginPath(locale, link({}, canonical))}
            />
          </>
        }
      />
      {ui.compare && <CompareBar />}
    </>
  );
}

/** Home page (L0): the jobs catalog right under the hero; filters lead to the indexable list pages. */
export async function HomeCatalog({ locale }: { locale: Locale }) {
  const section = LIST_PAGES.find((p) => p.key === "work")!.slug[locale];
  try {
    const resolved = await resolvePath(locale, section);
    if (resolved.type !== "list") return null;
    // cached for 60 s like the rest of the home page, so it stays statically regenerated (ISR)
    const { state, data, canonical } = await load(locale, resolved, {}, 60);
    return <Catalog locale={locale} data={data} canonical={canonical} state={state} path={listPath(locale, state)} />;
  } catch (error) {
    unstable_rethrow(error);
    console.error("HomeCatalog", error);
    return null; // API down: the rest of the home page still renders
  }
}

type CardProps = Parameters<typeof AdRow>[0];

/** A result: a job card in the jobs section (no kind badge there, the profession is its title), else an ad. */
function ResultCard({ jobs, showKind, ...props }: CardProps & { jobs: boolean }) {
  return jobs ? <ListingCard {...props} /> : <AdRow {...props} showKind={showKind} />;
}

type CatalogProps = {
  locale: Locale;
  data: SearchResponse;
  canonical: Pairs;
  state: ListState;
  path: string;
  /** list pages: the search box and the heading, above the results and level with the filters */
  head?: ReactNode;
  /** the count of results said as the page's heading ("20 382 properties all over Spain") */
  countTitle?: string;
  /** a third column on the right (SECTION_UI.rail) */
  rail?: ReactNode;
  /** a category page's SECTION_UI entry (its filter blocks); else the section's */
  uiKey?: string;
};

/** Filters panel (desktop) / bottom sheet (mobile) + results; used by list pages and the home page. */
export async function Catalog({ locale, data, canonical, state, path, head, countTitle, rail, uiKey }: CatalogProps) {
  const [t, tn, taxonomy] = await Promise.all([
    getTranslations("search"),
    getTranslations("navigation"),
    orFallback(getTaxonomy(locale), { sections: [] }),
  ]);
  const link = makeLinker(locale, state);
  const categories = taxonomy.sections.find((s) => s.key === state.section.key)?.categories ?? [];
  // a category page (the drivers) is its category: clearing keeps it and only drops what is inside
  const onCategoryPage = Boolean(uiKey && uiKey !== state.section.key);
  const kindLinks = listedKindLinks(categories, state, link, canonical);
  // a whole direction chosen (Vehículos' six kinds) is one chip, as it is one card above
  const pageUi = sectionUi(uiKey ?? state.section.key);
  const direction = chosenDirection(pageUi, kindLinks.listed.map((k) => k.key));
  const tBanner = await getTranslations("banners");
  const directionChip = direction && {
    label: tBanner(`${pageUi.directions?.dir}.directions.${direction.key}.name` as "motor.directions.vehiculos.name"),
    href: sectionHref(canonical, link),
  };
  const chips = activeChips(data, canonical, state, link, kindLinks, t, locale, onCategoryPage, directionChip);
  // jobs are compared by salary and shown as job cards; everything else by price, with its photo
  const jobs = isJobsSection(state.section.key);
  // a list mixing kinds (Motor's section page) names each card's kind; the newest ads offered instead too
  const mixes = !jobs && listMixesKinds(sectionUi(state.section.key), state, canonical);
  const foundKey = jobs ? "found" : "foundAds"; // "3 вакансії" ("3 vacancies") / "3 оголошення" ("3 ads")
  // "we will find you a job" only fits the jobs section, not a page of sofas
  const applyOptions = data.total === 0 && jobs ? await getApplicationOptions(locale) : null;
  // A bare "nothing found" page is a dead end: whatever the search was, show the section's newest
  // ads instead.
  const instead =
    data.total === 0
      ? await orFallback(searchListings(locale, state.section.key, [["sort", "new"]], 120), null)
      : null;
  const q = get(canonical, "q");
  const { sorts, cardLook, countBadge, viewSwitch } = sectionUi(state.section.key);
  const listClass = cardLook ? `search-list search-list--${cardLook}` : "search-list";
  // nearest first only makes sense around a town (the API measures from it)
  const nearest = data.location?.level === "municipio" ? ["distance"] : [];
  const sortOptions = [...(q ? ["relevance"] : []), ...(sorts ?? ["new", ...(jobs ? ["salary"] : ["price_asc", "price_desc"])]), ...nearest];
  const sortHref = (s: string) => link({}, setParam(canonical, "sort", s === (q ? "relevance" : "new") ? null : s));
  const sortLabel = (s: string) => t(`sort_${s}` as "sort_new");
  const tb = uiKey && sectionUi(uiKey).submitShowsCount ? await getTranslations(`banners.${uiKey}` as "banners.asesoria") : null;
  const showLabel = tb?.has("submit") ? `${tb("submit")} (${data.total})` : t("showResults", { count: data.total });

  return (
    <div
      className={["container search-layout", head ? "search-layout--head" : "", rail ? "search-layout--rail" : ""].filter(Boolean).join(" ")}
      {...LIST_PAGE_MARK}
    >
      {head && <div className="search-head">{head}</div>}
      <FiltersSheet
        total={data.total}
        activeCount={chips.length}
        labels={{ filters: t("filters"), close: t("close"), show: showLabel }}
      >
        <FiltersPanel data={data} pairs={canonical} state={state} link={link} kinds={kindLinks} uiKey={uiKey} />
      </FiltersSheet>

      <section className="search-results">
        <MaybeResultsView sectionKey={viewSwitch ? state.section.key : null}>
        {q && <TrackSearch q={q} found={data.total} />}
        <QuickFilters data={data} pairs={canonical} state={state} link={link} />
        <NearMe
          locale={locale}
          sectionKey={state.section.key}
          category={state.profession?.slug ?? state.sector?.slug ?? null}
          categoryKey={state.profession?.key ?? state.sector?.key ?? null}
          // the path's own filter ("with housing") is not in the canonical query, but it applies
          pairs={[...canonical, ...pathFilters(state.feature)]}
          jobs={jobs}
          listClass={listClass}
          enabled={Boolean(head)}
        >
        <div className="search-toolbar">
          {/* only the jobs section counts vacancies; everywhere else these are ads */}
          {countTitle ? (
            <h1 className="search-count search-count--title">
              {countTitle}
              {countBadge && <span className="search-count__badge">{t(foundKey, { count: data.total })}</span>}
            </h1>
          ) : (
            <p className="search-count">{t(foundKey, { count: data.total })}</p>
          )}
          <div className="chips-row">
            {chips.map((chip) => (
              <Link key={chip.key} href={chip.href} scroll={false} className="chip" aria-label={t("removeFilter")}>
                {chip.label} <X size={13} aria-hidden />
              </Link>
            ))}
            {chips.length > 1 && (
              <Link href={clearAllHref(link, clearKeepsCategory(state.section.key, uiKey))} className="chip chip--reset">
                {t("reset")}
              </Link>
            )}
          </div>
          {viewSwitch && <ViewSwitch labels={{ list: t("viewList"), grid: t("viewGrid") }} />}
          {sorts ? (
            <LinkSelect
              className="sort-select"
              align="end"
              label={t("sortBy")}
              value={data.sort}
              options={sortOptions.map((s) => ({ value: s, label: sortLabel(s), href: sortHref(s) }))}
            />
          ) : (
            <nav className="sort" aria-label={t("sort")}>
              {sortOptions.map((s) => (
                <Link
                  key={s}
                  href={sortHref(s)}
                  scroll={false}
                  className={data.sort === s ? "sort-link sort-link--active" : "sort-link"}
                  rel="nofollow"
                >
                  {sortLabel(s)}
                </Link>
              ))}
            </nav>
          )}
        </div>

        {data.understood && !data.understood.complete && (data.understood.category || data.understood.location) && (
          <p className="search-hint">
            {t("didYouMean")}{" "}
            <Link
              href={withQueryString(
                prefixed(locale, [state.section.slug, data.understood.category?.slug, data.understood.location?.slug].filter(Boolean).join("/")),
                data.understood.rest_q ? [["q", data.understood.rest_q]] : [],
              )}
            >
              {[data.understood.category?.name, data.understood.location?.name, data.understood.rest_q].filter(Boolean).join(" · ")}
            </Link>
          </p>
        )}
        {data.corrected && data.corrected.length > 0 && (
          <p className="search-hint">
            {t("correctedTo", {
              typed: data.corrected.map(([typed]) => typed).join(", "),
              used: data.corrected.map(([, used]) => used).join(", "),
            })}
          </p>
        )}
        {/* "пилосос" (vacuum cleaner) with none for sale: say these are related ads, not a match */}
        {data.close_enough && q && (
          <p className="search-hint">{t("closeEnough", { q, category: data.close_enough.category })}</p>
        )}
        {data.fuzzy && data.total > 0 && !data.close_enough && <p className="search-hint">{t("fuzzyNote")}</p>}

        {data.total === 0 ? (
          <div className="search-empty">
            <h2>{q ? t("noExactMatch", { q }) : t("emptyTitle")}</h2>
            {data.relaxations.length > 0 && (
              <>
                <p className="muted">{t("emptyText")}</p>
                <ul className="relaxations">
                  {data.relaxations.map((r) => {
                    const pairs = parsePairs(r.query).filter(([k]) => k !== "housing");
                    const target =
                      r.kind === "province" && r.location
                        ? link({ location: r.location }, pairs)
                        : r.kind === "spain"
                          ? link({ location: null }, pairs)
                          : link({}, pairs);
                    return (
                      <li key={r.kind}>
                        <Link href={target} className={r.count === 0 ? "relaxation relaxation--zero" : "relaxation"}>
                          <span>{t(`relax_${r.kind}`, { value: r.label_value ?? "" })}</span>
                          <span className="facet-count">
                            {t(foundKey, { count: r.count })}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {applyOptions && (
              <div className="search-apply">
                <p className="muted">{t("pickJobText")}</p>
                <ApplicationForm sectors={applyOptions.sectors} cities={applyOptions.cities} title={t("pickJobTitle")} />
              </div>
            )}
            {instead && instead.items.length > 0 && (
              <>
                <h3>{t("insteadTitle", { section: state.section.name })}</h3>
                <ul className={listClass} {...LIST_ITEMS_MARK}>
                  {instead.items.slice(0, 6).map((item) => (
                    <li key={item.id}>
                      <ResultCard jobs={jobs} listing={item} locale={locale} showKind={Boolean(sectionUi(state.section.key).directions)} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : (
          <>
          {/* shown while a filter, the sort or the page is changing (base.css, html[data-nav="list"]) */}
          <p className="results-updating" aria-hidden="true">
            {tn("updating")}
          </p>
          <ul className={listClass} {...LIST_ITEMS_MARK}>
            {data.items.map((item) => (
              <li key={item.id}>
                <ResultCard
                  jobs={jobs}
                  listing={item}
                  locale={locale}
                  showKind={mixes}
                  note={
                    item.distance_km !== null && data.location && item.location?.slug !== data.location.slug
                      ? t("distance", { km: Math.round(item.distance_km), city: data.location.name })
                      : undefined
                  }
                />
              </li>
            ))}
          </ul>
          </>
        )}

        {data.pages > 1 && (
          <nav className="pagination">
            {data.page > 1 ? (
              <Link href={withQueryString(path, setParam(canonical, "page", data.page > 2 ? String(data.page - 1) : null))} rel="prev">
                {t("prev")}
              </Link>
            ) : (
              <span />
            )}
            <span className="muted">{t("pageOf", { page: data.page, total: data.pages })}</span>
            {data.page < data.pages ? (
              <Link href={withQueryString(path, sortPairs([...canonical.filter(([k]) => k !== "page"), ["page", String(data.page + 1)]]))} rel="next">
                {t("next")}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
        </NearMe>
        </MaybeResultsView>
      </section>
      {rail}
    </div>
  );
}

/** The results in a "list / grid" box when the section offers the choice, as they are otherwise. */
function MaybeResultsView({ sectionKey, children }: { sectionKey: string | null; children: ReactNode }) {
  return sectionKey ? <ResultsView sectionKey={sectionKey}>{children}</ResultsView> : children;
}

function withQueryString(path: string, pairs: Pairs): string {
  const query = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%2C/gi, ",")}`).join("&");
  return query ? `${path}?${query}` : path;
}

type Translate = Awaited<ReturnType<typeof getTranslations<"search">>>;

function activeChips(
  data: SearchResponse,
  pairs: Pairs,
  state: ListState,
  link: Linker,
  kinds: ListedKinds,
  t: Translate,
  locale: Locale,
  onCategoryPage = false,
  direction: { label: string; href: string } | null = null,
) {
  const chips: { key: string; label: string; href: string }[] = [];
  const q = get(pairs, "q");
  if (q) chips.push({ key: "q", label: `«${q}»`, href: link({}, setParam(pairs, "q", null)) });
  if (state.profession) chips.push({ key: "profession", label: state.profession.name, href: link({ profession: null }, pairs) });
  // on a category page the sector is the page itself, not a filter to take away
  else if (state.sector && !onCategoryPage) chips.push({ key: "sector", label: state.sector.name, href: link({ sector: null }, pairs) });
  // several kinds chosen together: a chip each, or one for the whole direction they make up
  if (direction) chips.push({ key: "direction", ...direction });
  else for (const kind of kinds.listed) chips.push({ key: `kind:${kind.key}`, label: kind.name, href: kinds.href(kind.key) });
  if (state.feature) chips.push({ key: "housing", label: t("housing"), href: link({ feature: null }, pairs) });
  if (data.location) chips.push({ key: "location", label: data.location.name, href: link({ location: null }, setParam(pairs, "radius", null)) });
  for (const key of TIER2_CHIP_KEYS) {
    const value = get(pairs, key);
    if (!value) continue;
    for (const v of value.split(",")) {
      const label =
        key === "salary_min"
          ? t("salaryValue", { amount: v })
          : key === "radius"
            ? t("radiusValue", { km: v })
            : SWITCH_CHIP_KEYS.includes(key)
              ? t(key as "no_language")
              : t(`${key}_${v}` as "schedule_full");
      const rest = value.split(",").filter((x) => x !== v).join(",");
      chips.push({ key: `${key}:${v}`, label, href: link({}, setParam(pairs, key, rest || null)) });
    }
  }
  // "from–to": one chip for the whole range, e.g. "Рік: 2015–2020" ("Year"), "Ціна: до 8 000 €"
  // ("Price: up to")
  for (const group of data.facets.filter((g) => g.type === "range")) {
    const { chosen_from: lo, chosen_to: hi } = group;
    if (lo === null && hi === null) continue;
    const n = (v: number) => formatFilterNumber(group.key, v, locale);
    const span = lo !== null && hi !== null ? `${n(lo)}–${n(hi)}` : lo !== null ? t("rangeFromValue", { value: n(lo) }) : t("rangeToValue", { value: n(hi!) });
    const unit = group.key === "price" ? " €" : group.unit ? ` ${group.unit}` : "";
    chips.push({
      key: group.key,
      label: `${group.label ?? t(group.key as "price")}: ${span}${unit}`,
      href: link({}, setParam(pairs, group.key, null)),
    });
  }
  // attributes of the profession (tier 3) and tags of the section (tier 2) share the a.<key> form
  for (const group of data.facets.filter((g) => g.key.startsWith("a.") && g.type !== "range")) {
    const value = get(pairs, group.key);
    if (!value) continue;
    for (const v of value.split(",")) {
      const option = group.values.find((o) => o.value === v);
      const rest = value.split(",").filter((x) => x !== v).join(",");
      chips.push({
        key: `${group.key}:${v}`,
        label: group.type === "bool" ? (group.label ?? v) : `${group.label}: ${option?.label ?? v}`,
        href: link({}, setParam(pairs, group.key, rest || null)),
      });
    }
  }
  return chips;
}
