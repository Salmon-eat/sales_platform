import type { FormField, HeadSelect } from "@/lib/sections";
import { formatFilterNumber } from "@/lib/listing-format";
import { get, type Pairs } from "@/lib/search-url";
import type { AttributeDef, CategoryNode, LocationRef, SearchResponse } from "@/lib/types";

import type { FormFieldView } from "./HeadForm";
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
    const [lo = "", hi = ""] = (get(pairs, field.param) ?? "").split("-");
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
