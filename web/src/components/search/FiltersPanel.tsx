import { ChevronDown } from "lucide-react";
import { CrawlLink as Link } from "@/components/CrawlLink";
import { getLocale, getTranslations } from "next-intl/server";
import { Fragment, type ReactNode } from "react";

import { iconByName } from "@/lib/category-icons";
import { kindChoice, type ListedKinds } from "@/lib/kind-choice";
import { shownBlocks } from "@/lib/kind-directions";
import { toggleMark } from "@/lib/navigation-pending";
import { SEARCHABLE_FROM } from "@/lib/facet-search";
import { facetSlider, facetTitle, facetValueLabel, NEW_PERIOD, onValue } from "@/lib/facets";
import { valuePhotos } from "@/lib/filter-photos";
import { clearAllHref, type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import { clearKeepsCategory, type FilterBlock, isJobsSection, sectionUi } from "@/lib/sections";
import { get, type Pairs, setParam } from "@/lib/search-url";
import type { FacetGroup, NamedSlug, SearchResponse } from "@/lib/types";

import { FacetSearch } from "./FacetSearch";
import { LinkSelect } from "./LinkSelect";
import { PlaceFilter } from "./PlaceFilter";
import { RangeFilter } from "./RangeFilter";
import { RememberBlocks } from "./RememberBlocks";
import { SliderFilter } from "./SliderFilter";

const VISIBLE_TIER2_GROUPS = 4; // spec §5: tier 2 collapses after 4 items
const PRIORITY = [
  "price",
  "a.year",
  "a.km",
  "salary_min",
  "a.documents",
  "a.suitable_for",
  "schedule",
  "a.team_language",
  "a.housing_cost",
  "a.benefits",
  "contract",
  "radius",
];

type Props = {
  data: SearchResponse;
  pairs: Pairs;
  state: ListState;
  link: Linker;
  /** the kinds listed beside the results, switched on or off (lib/kind-choice) */
  kinds: ListedKinds;
  /** the SECTION_UI entry whose filter blocks are shown: the section's, or a category page's */
  uiKey?: string;
};

export async function FiltersPanel({ data, pairs, state, link, kinds, uiKey }: Props) {
  const t = await getTranslations("search");
  const locale = await getLocale();
  const tier2 = data.facets.filter((g) => g.tier === 2);
  const tier3 = data.facets.filter((g) => g.tier === 3);
  const noLocation = setParam(pairs, "radius", null);

  const facets = makeFacetLinks(link, state, pairs);
  const facetLink = facets.href;
  const active = facets.active;
  const valueLabel = (group: FacetGroup, value: string, label: string | null) => facetValueLabel(group, value, label, t);

  // spec §11 mockup: yes/no conditions are switches, single-choice values are segmented pills, tier 3 are chips
  const variant = (group: FacetGroup) =>
    group.tier === 3 ? "pills" : group.type === "bool" ? "switch" : group.type === "single" ? "segmented" : "check";

  function Item({
    group,
    value,
    label,
    count,
    look,
    icon,
    photo,
  }: {
    group: FacetGroup;
    value: string;
    label: string;
    count: number;
    look?: ReturnType<typeof variant> | "photos";
    icon?: string;
    photo?: string;
  }) {
    const on = active(group.key, value, group.type);
    const kind = look ?? variant(group);
    const Icon = icon ? iconByName(icon) : null;
    return (
      <li>
        <Link
          href={facetLink(group.key, value, group.type)}
          scroll={false}
          {...toggleMark(`${group.key}:${value}`)}
          className={`facet facet--${kind} ${on ? "facet--active" : ""} ${count === 0 && !on ? "facet--zero" : ""}`}
          aria-current={on ? "true" : undefined}
          rel={group.key === "housing" ? undefined : "nofollow"}
        >
          {kind === "check" && <span className="facet-mark" aria-hidden />}
          {photo && <img src={photo} alt="" width={240} height={160} loading="lazy" className="facet-photo" />}
          {Icon && <Icon size={15} aria-hidden />}
          <span className="facet-label">{label}</span>
          <span className="facet-count">{count}</span>
          {kind === "switch" && <span className="facet-switch" aria-hidden />}
        </Link>
      </li>
    );
  }

  /** Values with vacancies (and the chosen ones) are shown; the empty ones wait behind "show N more". */
  function Split({ items }: { items: { key: string; zero: boolean; node: ReactNode }[] }) {
    const shown = items.filter((i) => !i.zero);
    const hidden = items.filter((i) => i.zero);
    return (
      <>
        <ul>{shown.map((i) => <Fragment key={i.key}>{i.node}</Fragment>)}</ul>
        {hidden.length > 0 && (
          <details className="facet-zero">
            <summary>{t("showMore", { count: hidden.length })}</summary>
            <ul>{hidden.map((i) => <Fragment key={i.key}>{i.node}</Fragment>)}</ul>
          </details>
        )}
      </>
    );
  }

  /** One filter group. Inside a block that already names it (bare) it has no heading of its own. */
  function Group({
    group,
    look,
    icons,
    photo,
    bare = false,
  }: {
    group: FacetGroup;
    look?: FilterBlock["look"] | ReturnType<typeof variant>;
    icons?: Record<string, string>;
    photo?: (value: string) => string | undefined;
    bare?: boolean;
  }) {
    if (group.type === "range") {
      // no ad has this number yet (spare parts have no mileage): nothing to narrow
      if (group.min === null && group.chosen_from === null && group.chosen_to === null) return null;
      return (
        <RangeFilter
          param={group.key}
          label={facetTitle(group, t)}
          unit={group.key === "price" ? "€" : group.unit}
          min={group.min}
          max={group.max}
          from={group.chosen_from}
          to={group.chosen_to}
          base={link({}, setParam(pairs, group.key, null))}
          locale={locale}
          bare={bare}
        />
      );
    }
    const slider = facetSlider(group);
    if (slider) {
      const chosen = Number(get(pairs, group.key));
      return (
        <div className="facet-group">
          {!bare && <h3>{facetTitle(group, t)}</h3>}
          <SliderFilter slider={slider} value={chosen > 0 ? chosen : null} base={link({}, setParam(pairs, group.key, null))} />
        </div>
      );
    }
    if (group.type === "bool") {
      // a yes/no condition is one switch named by itself, not a heading over a lone "yes"
      const value = onValue(group);
      const count = group.values.find((v) => v.value === value)?.count ?? 0;
      if (count === 0 && !active(group.key, value, group.type)) return null;
      return (
        <div className="facet-group facet-group--switch">
          <ul>
            <Item group={group} value={value} label={group.label ?? t(group.key as "housing")} count={count} look="switch" />
          </ul>
        </div>
      );
    }
    if (look === "select") {
      // a long list (car makes) as one drop-down; the values without ads are left out
      const values = group.values.filter((v) => v.count > 0 || active(group.key, v.value, group.type));
      if (values.length === 0) return null;
      return (
        <LinkSelect
          className="facet-select"
          name={facetTitle(group, t)}
          value={get(pairs, group.key) ?? ""}
          options={[
            { value: "", label: t("anyValue"), href: link({}, setParam(pairs, group.key, null)) },
            ...values.map((v) => ({
              value: v.value,
              label: `${valueLabel(group, v.value, v.label)} (${v.count})`,
              href: link({}, setParam(pairs, group.key, v.value)),
            })),
          ]}
        />
      );
    }
    const items = group.values.map((v) => ({
      key: v.value,
      zero: v.count === 0 && !active(group.key, v.value, group.type),
      node: (
        <Item group={group} value={v.value} label={valueLabel(group, v.value, v.label)} count={v.count} look={look} icon={icons?.[v.value]} photo={photo?.(v.value)} />
      ),
    }));
    if (items.every((i) => i.zero)) return null; // nothing to pick here right now
    return (
      <div className={`facet-group facet-group--${look ?? variant(group)}`}>
        {!bare && <h3>{facetTitle(group, t)}</h3>}
        <Split items={items} />
      </div>
    );
  }

  // switches on top: "new" first, then yes/no conditions (housing, no language…)
  const posted = tier2.find((g) => g.key === "posted" && g.values.some((v) => v.value === NEW_PERIOD));
  // the first four blocks stay open (spec §5); the same order for everybody, whatever language the site
  // is read in (it says nothing about a visitor's papers)
  const rank = (key: string) => {
    const i = PRIORITY.indexOf(key);
    return i === -1 ? PRIORITY.length : i;
  };
  const bools = [...(posted ? [posted] : []), ...tier2.filter((g) => g.type === "bool").sort((a, b) => rank(a.key) - rank(b.key))];
  // price, year and kilometres stand right under the categories, as on every car and classifieds site
  const ranges = tier2.filter((g) => g.type === "range").sort((a, b) => rank(a.key) - rank(b.key));
  const others = tier2
    .filter((g) => g.type !== "bool" && g.type !== "range" && g.key !== "posted")
    .sort((a, b) => rank(a.key) - rank(b.key));
  const blocks: ({ kind: "bools" } | { kind: "group"; group: FacetGroup })[] = [
    ...(bools.length ? [{ kind: "bools" as const }] : []),
    ...others.map((group) => ({ kind: "group" as const, group })),
  ];
  const visible = VISIBLE_TIER2_GROUPS;
  const renderBlock = (block: (typeof blocks)[number]) =>
    block.kind === "bools" ? (
      <div key="bools" className="facet-group facet-group--switch">
        <Split
          items={bools.map((g) => {
            const value = onValue(g);
            const count = g.values.find((v) => v.value === value)?.count ?? 0;
            return {
              key: g.key,
              zero: count === 0 && !active(g.key, value, g.type),
              node:
                g.key === "posted" ? (
                  <Item group={g} value={value} label={t(`posted_${NEW_PERIOD}`)} count={count} look="switch" />
                ) : (
                  <Item group={g} value={value} label={g.label ?? t(g.key as "housing")} count={count} />
                ),
            };
          })}
        />
      </div>
    ) : (
      <Group key={block.group.key} group={block.group} />
    );

  const jobs = isJobsSection(state.section.key);
  const categoryBlock = tier3.length > 0 && data.category && (
    <div className="facet-block facet-block--category">
      <h2>{t("attributes", { category: data.category.name })}</h2>
      {tier3.map((g) => (
        <Group key={g.key} group={g} />
      ))}
    </div>
  );

  // tier 1: which categories are listed depends on what is selected
  const selected = state.profession ?? state.sector;


  const places = (
    <>
      <ul>
        {state.location && (
          <li>
            <Link href={link({ location: null }, noLocation)} scroll={false} className="facet facet--back">
              ← {t("allPlaces")}
            </Link>
          </li>
        )}
        {data.places.slice(0, 10).map((p) => (
          <li key={p.slug}>
            <Link
              href={link({ location: p.selected ? null : p.slug }, noLocation)}
              {...toggleMark(`place:${p.slug}`)}
              scroll={false}
              className={`facet facet--check ${p.selected ? "facet--active" : ""}`}
            >
              <span className="facet-mark facet-mark--radio" aria-hidden />
              <span className="facet-label">{p.name}</span>
              <span className="facet-count">{p.count}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data.spain_wide > 0 && <p className="facet-note">{t("spainWideNote", { count: data.spain_wide })}</p>}
    </>
  );

  const categoryLinks = (
    <Split
      items={data.categories.map((c) => ({
        key: String(c.id),
        zero: c.count === 0 && !c.selected,
        node: (
          <li>
            <Link
              href={kinds.href(c.key)}
              {...toggleMark(kindChoice(c.key))}
              scroll={false}
              className={`facet facet--check ${c.selected ? "facet--active" : ""} ${c.count === 0 && !c.selected ? "facet--zero" : ""}`}
            >
              <span className="facet-mark" aria-hidden />
              <span className="facet-label">{c.name}</span>
              <span className="facet-count">{c.count}</span>
            </Link>
          </li>
        ),
      }))}
    />
  );
  // a long list (150 professions, 36 specialities) gets a field to find one by typing
  const categoryList =
    data.categories.length >= SEARCHABLE_FROM ? (
      <FacetSearch placeholder={t("listSearch")} nothing={t("listNothing")}>
        {categoryLinks}
      </FacetSearch>
    ) : (
      categoryLinks
    );

  const blockUi = sectionUi(uiKey ?? state.section.key);
  // a section of directions (Motor) shows a kind's fields only once that kind is chosen
  const allowed = shownBlocks(blockUi, state, pairs);
  const blockSpec = blockUi.filterBlocks?.filter((b) => !allowed || allowed.has(b.key));
  // a category page (the drivers) is its category: clearing keeps it
  const onCategoryPage = Boolean(uiKey && uiKey !== state.section.key);
  const clearHref = clearAllHref(link, clearKeepsCategory(state.section.key, uiKey));
  if (blockSpec) {
    const tAll = await getTranslations();
    const listed = new Set(blockSpec.flatMap((b) => [b.key, ...(b.keys ?? [])]));
    const groups = [...tier2, ...tier3];
    // a group worth showing: a value with ads, one already chosen, or a range with numbers
    const offers = (g: FacetGroup) =>
      g.type === "range" ? g.min !== null || g.chosen_from !== null || g.chosen_to !== null : g.values.some((v) => v.count > 0 || active(g.key, v.value, g.type));
    const extraGroups = (block: FilterBlock) =>
      (block.keys ?? []).filter((key) => key !== block.key).flatMap((key) => groups.filter((g) => g.key === key && offers(g)));
    const place = data.places.find((p) => p.selected)?.name ?? null;
    const content = (block: FilterBlock): { title: string; on: boolean; node: ReactNode } | null => {
      const extra = extraGroups(block);
      if (block.key === "place") {
        return {
          title: t("panelWhere"),
          on: Boolean(state.location) || extra.some((g) => get(pairs, g.key)),
          node: (
            <>
              <PlaceFilter
                base={link({ location: null }, noLocation)}
                hint={t("placeHint")}
                current={place}
                scope={{ section: state.section.key, category: state.profession?.slug ?? state.sector?.slug ?? null }}
              />
              <div className="facet-group facet-group--check">{places}</div>
              {extra.map((g) => (
                <Group key={g.key} group={g} />
              ))}
            </>
          ),
        };
      }
      if (block.key === "category") {
        // the block's own name ("Property type") when the section gives one
        const title = block.titleKey ? tAll(block.titleKey) : t("categoriesAds");
        // on a category page the category is the page itself: the block opens for a kind chosen inside it
        const chosen = onCategoryPage ? state.profession : selected;
        return { title, on: Boolean(chosen), node: <div className="facet-group facet-group--check">{categoryList}</div> };
      }
      if (block.key === "more") {
        // only groups with something to pick or already picked: a kind without these fields gets no empty block
        const rest = groups.filter((g) => !listed.has(g.key) && g.key !== "posted" && offers(g));
        if (rest.length === 0) return null;
        return {
          // a section may name it ("Technical details" for vehicles)
          title: block.titleKey ? tAll(block.titleKey) : t("moreFilters"),
          on: rest.some((g) => get(pairs, g.key)),
          node: rest.map((g) => <Group key={g.key} group={g} />),
        };
      }
      const group = groups.find((g) => g.key === block.key);
      if (!group) {
        // a block of several groups ("Documents": Code 95, ADR, tachograph card…) shows those with ads
        if (extra.length === 0 || !block.titleKey) return null;
        return {
          title: tAll(block.titleKey),
          on: extra.some((g) => get(pairs, g.key)),
          node: extra.map((g) => <Group key={g.key} group={g} look={block.look} photo={valuePhotos(block, g.key)} />),
        };
      }
      if (extra.length > 0) {
        return {
          title: block.titleKey ? tAll(block.titleKey) : facetTitle(group, t),
          on: [group, ...extra].some((g) => get(pairs, g.key)),
          node: [group, ...extra].map((g) => <Group key={g.key} group={g} look={block.look} photo={valuePhotos(block, g.key)} />),
        };
      }
      return {
        title: facetTitle(group, t),
        on: Boolean(get(pairs, group.key)),
        node: <Group group={group} look={block.look} icons={block.valueIcons} photo={valuePhotos(block, group.key)} bare />,
      };
    };
    return (
      <div className="filters filters--blocks">
        <div className="filters-head">
          <h2 className="filters-title">{t("filtersTitle")}</h2>
          <Link href={clearHref} scroll={false} className="filters-clear">
            {t("clearFilters")}
          </Link>
        </div>
        {blockSpec.map((block) => {
          const filled = content(block);
          if (!filled) return null;
          const Icon = iconByName(block.icon);
          return (
            <details
              key={block.key}
              className="filter-block"
              open={block.open || filled.on}
              data-block={block.key}
              data-chosen={filled.on ? "1" : undefined}
            >
              <summary>
                <Icon size={18} aria-hidden />
                <span>{filled.title}</span>
                <ChevronDown size={16} className="filter-block__chevron" aria-hidden />
              </summary>
              <div className="filter-block__body">{filled.node}</div>
            </details>
          );
        })}
        <RememberBlocks scope={uiKey ?? state.section.key} />
        {/* a long panel is cleared from its foot too, without scrolling back up */}
        <Link href={clearHref} scroll={false} className="filters-clear filters-clear--foot">
          {t("clearFilters")}
        </Link>
      </div>
    );
  }

  return (
    <div className="filters">
      <h2 className="filters-title">{t("filters")}</h2>
      <div className="facet-group facet-group--check">
        {/* professions in the jobs section, categories (dogs, flats, vans) everywhere else */}
        <h3>{t(jobs ? "categories" : "categoriesAds")}</h3>
        <ul>
          {selected && (
            <li>
              <Link
                href={state.profession ? link({ profession: null }, pairs) : link({ sector: null }, pairs)}
                scroll={false}
                className="facet facet--back"
              >
                ← {state.profession ? state.sector?.name : t(jobs ? "allCategories" : "allCategoriesAds")}
              </Link>
            </li>
          )}
        </ul>
        {categoryList}
      </div>

      {ranges.map((g) => (
        <Group key={g.key} group={g} />
      ))}
      {/* a car is chosen by its make before its town; a job by its town first */}
      {!jobs && categoryBlock}

      <div className="facet-group facet-group--check">
        <h3>{t("places")}</h3>
        {places}
      </div>

      {jobs && categoryBlock}

      {blocks.slice(0, visible).map(renderBlock)}
      {blocks.length > visible && (
        <details
          className="facet-more"
          open={blocks.slice(visible).some((b) => b.kind === "group" && get(pairs, b.group.key))}
        >
          <summary>{t("moreFilters")}</summary>
          {blocks.slice(visible).map(renderBlock)}
        </details>
      )}
    </div>
  );
}
