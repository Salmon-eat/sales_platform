import { CrawlLink as Link } from "@/components/CrawlLink";
import { getLocale, getTranslations } from "next-intl/server";

import { facetValueLabel } from "@/lib/facets";
import { type Linker, type ListState, makeFacetLinks } from "@/lib/list-url";
import type { Pairs } from "@/lib/search-url";
import { quickFilters, quickWord } from "@/lib/sections";
import type { SearchResponse } from "@/lib/types";

type Props = { data: SearchResponse; pairs: Pairs; state: ListState; link: Linker };

/**
 * One-click filters above the list ("With housing", "No experience", "Part-time"…), the way Jobtoday
 * does it: the ones people reach for most, without opening the panel. Which ones is section data
 * (SECTION_UI); each shows how many ads it leaves and is left out while it would leave none.
 */
export async function QuickFilters({ data, pairs, state, link }: Props) {
  const locale = await getLocale();
  const choices = quickFilters(state.section.key, locale);
  if (choices.length === 0) return null;
  const t = await getTranslations("search");
  const facets = makeFacetLinks(link, state, pairs);
  // a section with its own words for the buttons has them under its banner's messages
  const tPage = choices.some((c) => quickWord(state.section.key, c))
    ? await getTranslations(`banners.${state.section.key}` as "banners.inmobiliaria")
    : null;

  const buttons = choices.flatMap(([key, value]) => {
    const group = data.facets.find((g) => g.key === key);
    const option = group?.values.find((v) => v.value === value);
    if (!group || !option) return [];
    const on = facets.active(key, value, group.type);
    if (option.count === 0 && !on) return [];
    const word = quickWord(state.section.key, [key, value]);
    const label = word && tPage ? tPage(`quick.${word}`) : facetValueLabel(group, value, option.label, t);
    return [{ key: `${key}:${value}`, group, value, count: option.count, on, label }];
  });
  if (buttons.length === 0) return null;

  return (
    <nav className="quick-filters" aria-label={t("quickFilters")}>
      {buttons.map((b) => (
        <Link
          key={b.key}
          href={facets.href(b.group.key, b.value, b.group.type)}
          scroll={false}
          rel="nofollow"
          className={b.on ? "quick-filter quick-filter--on" : "quick-filter"}
          aria-pressed={b.on}
        >
          {b.label}
          <span className="quick-filter__count">{b.count}</span>
        </Link>
      ))}
    </nav>
  );
}
