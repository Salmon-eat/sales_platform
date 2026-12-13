import type { FormField, HeadSelect } from "@/lib/sections";
import { splitRange } from "@/lib/range-value";
import { get, type Pairs } from "@/lib/search-url";
import { categoryKey, offersKind } from "@/lib/taxonomy";
import type { AttributeDef, CategoryNode, LocationRef, SearchResponse } from "@/lib/types";

import type { FormFieldView } from "./HeadForm";
import type { SearchSelect } from "./SearchBox";

type Words = { kind: string; price: string; anyKind: string; anyValue: string; from: string; upTo: string };

/**
 * The drop-downs of a section's head search, from SECTION_UI.headSearch: the categories (from the
 * taxonomy), a one-choice filter with the labels and the chosen value of this page, a price range.
 */
export function headSelects(
  selects: HeadSelect[],
  { categories, data, pairs, sectorSlug, words }: {
    categories: CategoryNode[];
    data: SearchResponse;
    pairs: Pairs;
    sectorSlug: string | null;
    words: Words;
  },
): SearchSelect[] {
  return selects.flatMap((select): SearchSelect[] => {
    if (select.param === "category") {
      // a kind without ads is not offered (lib/taxonomy offersKind), the chosen one always
      const counts = data.category_counts ?? {};
      const options = categories
        .filter((c) => offersKind(counts[categoryKey(c)], c.slug === sectorSlug))
        .map((c) => ({ value: c.slug, label: c.name }));
      return [{ type: "choice", param: "category", label: words.kind, icon: select.icon, anyLabel: words.anyKind, options, value: sectorSlug }];
    }
    if (select.param === "price") {
      const rangeWords = { from: words.from, upTo: words.upTo };
      return [{ type: "range", param: "price", label: words.price, icon: select.icon, anyLabel: words.anyValue, words: rangeWords, unit: "€", value: get(pairs, "price") }];
    }
    const group = data.facets.find((g) => g.key === select.param);
    if (!group) return [];
    const options = group.values.map((v) => ({ value: v.value, label: v.label ?? v.value }));
    return [{ type: "choice", param: select.param, label: group.label ?? select.param, icon: select.icon, anyLabel: words.anyValue, options, value: get(pairs, select.param) }];
  });
}

/**
 * The fields of a section's head form (SECTION_UI.headForm) in the page language, filled with what this
 * page already searches for. Labels and options come from the taxonomy: the section's own fields and
 * those of the category the form searches.
 */
export function headFormFields(
  fields: FormField[],
  { attributes, pairs, place, words, label }: {
    attributes: AttributeDef[];
    pairs: Pairs;
    place: LocationRef | null;
    words: { price: string; place: string; placeHint: string; from: string; upTo: string };
    /** a message by its full key, for the fields that name themselves (the model) */
    label: (key: string) => string;
  },
): FormFieldView[] {
  return fields.flatMap((field): FormFieldView[] => {
    if (field.look === "place") return [{ param: "location", look: "place", label: words.place, hint: words.placeHint, place }];
    if (field.look === "text") {
      return [{ param: "q", look: "text", label: label(field.labelKey), hint: label(field.hintKey), value: get(pairs, "q") ?? "" }];
    }
    const attr = field.param === "price" ? null : attributes.find((a) => `a.${a.key}` === field.param);
    if (field.param !== "price" && !attr) return []; // a field the taxonomy no longer has
    if (field.look === "select") {
      const options = (attr?.options ?? []).map((o) => ({ value: o.value, label: o.label }));
      return [{ param: field.param, look: "select", label: attr!.label, options, value: get(pairs, field.param) ?? "" }];
    }
    // one end of a range: "-25000" is "up to 25 000", "2018-" is "from 2018"
    const [lo, hi] = splitRange(get(pairs, field.param));
    const unit = field.param === "price" ? "€" : attr!.unit;
    return [
      {
        param: field.param,
        look: field.look,
        label: `${field.param === "price" ? words.price : attr!.label}${unit ? ` (${unit})` : ""}`,
        hint: field.look === "from" ? words.from : words.upTo,
        value: field.look === "from" ? lo : hi,
        other: field.look === "from" ? hi : lo,
      },
    ];
  });
}
