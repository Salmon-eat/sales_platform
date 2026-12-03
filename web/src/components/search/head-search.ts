import type { HeadSelect } from "@/lib/sections";
import { formatFilterNumber } from "@/lib/listing-format";
import { get, type Pairs } from "@/lib/search-url";
import type { CategoryNode, SearchResponse } from "@/lib/types";

import type { SearchSelect } from "./SearchBox";

type Words = { kind: string; price: string; anyKind: string; anyValue: string; upTo: (amount: string) => string };

/**
 * The drop-downs of a section's head search, from SECTION_UI.headSearch: the categories (from the
 * taxonomy), a one-choice filter with the labels and the chosen value of this page, a price cap.
 */
export function headSelects(
  selects: HeadSelect[],
  { categories, data, pairs, sectorSlug, locale, words }: {
    categories: CategoryNode[];
    data: SearchResponse;
    pairs: Pairs;
    sectorSlug: string | null;
    locale: string;
    words: Words;
  },
): SearchSelect[] {
  return selects.flatMap((select): SearchSelect[] => {
    if (select.param === "category") {
      const options = categories.map((c) => ({ value: c.slug, label: c.name }));
      return [{ param: "category", label: words.kind, icon: select.icon, anyLabel: words.anyKind, options, value: sectorSlug }];
    }
    if (select.param === "price") {
      const options = select.upTo.map((n) => ({ value: `-${n}`, label: words.upTo(formatFilterNumber("price", n, locale)) }));
      const value = get(pairs, "price");
      return [{ param: "price", label: words.price, icon: select.icon, anyLabel: words.anyValue, options, value: options.some((o) => o.value === value) ? value : null }];
    }
    const group = data.facets.find((g) => g.key === select.param);
    if (!group) return [];
    const options = group.values.map((v) => ({ value: v.value, label: v.label ?? v.value }));
    return [{ param: select.param, label: group.label ?? select.param, icon: select.icon, anyLabel: words.anyValue, options, value: get(pairs, select.param) }];
  });
}
