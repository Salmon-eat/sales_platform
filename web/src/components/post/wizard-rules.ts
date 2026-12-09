import type { AttributeDef, LocationRef } from "@/lib/types";

export const PRICE_KINDS = ["fixed", "negotiable", "free"] as const;
export type PriceKind = (typeof PRICE_KINDS)[number];

/** Everything the person has typed so far; saved to the API as a draft once it has a town. */
export type Draft = {
  sectionKey: string;
  categoryId: number;
  title: string;
  description: string;
  attributes: Record<string, unknown>;
  price: string;
  pricePeriod: string;
  priceKind: PriceKind;
  town: LocationRef | null;
  /** the exact place, only if the person put it on the map; a new town drops it */
  pin: { lat: number; lon: number } | null;
  contactName: string;
  contactPhone: string;
  /** the trade in the person's words, where the category asks for it ("Other") */
  otherProfession: string;
};

/**
 * The steps in order. The ad is saved as a draft after "contact", the first moment the API accepts it
 * (it needs the town); photos are attached to a saved ad, so they come right after.
 */
export const STEPS = ["what", "details", "place", "contact", "photos", "check"] as const;
export type StepKey = (typeof STEPS)[number];
export const SAVE_AFTER: StepKey = "contact";

/** The same limits as the API, so the form stops a mistake before a round trip. */
export const TITLE_MIN = 5;
export const TITLE_MAX = 120;
export const DESCRIPTION_MIN = 20;
export const DESCRIPTION_MAX = 5000;

/** What a step still needs: a field key, and the minimum length when it is too short rather than empty. */
export type Gap = { key: string; min?: number };

const empty = (value: unknown) =>
  value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);

/** The steps a category goes through: no "details" step when it has no characteristics. */
export function stepsFor(fields: AttributeDef[]): StepKey[] {
  return STEPS.filter((step) => step !== "details" || fields.length > 0);
}

/** What the chosen category asks on top of its fields: today only whether it wants the trade named. */
export type CategoryNeeds = { asksName: boolean };

export function gaps(
  step: StepKey,
  draft: Draft,
  fields: AttributeDef[],
  required: string[],
  needs: CategoryNeeds = { asksName: false },
): Gap[] {
  switch (step) {
    case "what": {
      const out: Gap[] = [];
      if (!draft.categoryId) out.push({ key: "category" });
      if (needs.asksName && draft.otherProfession.trim().length < 2) out.push({ key: "otherProfession" });
      if (draft.title.trim().length < TITLE_MIN) out.push({ key: "title", min: TITLE_MIN });
      if (draft.description.trim().length < DESCRIPTION_MIN) out.push({ key: "description", min: DESCRIPTION_MIN });
      return out;
    }
    case "details":
      return fields.filter((f) => required.includes(f.key) && empty(draft.attributes[f.key])).map((f) => ({ key: f.key }));
    case "place":
      return draft.town ? [] : [{ key: "town" }];
    default:
      return [];
  }
}
