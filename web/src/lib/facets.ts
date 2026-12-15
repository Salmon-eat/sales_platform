import type { FacetGroup } from "./types";

/** Any "search" translator: the server one (getTranslations) and the client one (useTranslations). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Translate = (key: any, values?: any) => string;

/** A filter group's heading: the dictionary's label for attributes, the site's own words for the rest. */
export function facetTitle(group: FacetGroup, t: Translate): string {
  return group.label ?? t(group.key);
}

/** One value of a filter group, as a person reads it: "Неповний день" (part-time), "від 1 500 €"
 * (from €1,500), "Українською" (in Ukrainian). */
export function facetValueLabel(group: FacetGroup, value: string, label: string | null, t: Translate): string {
  // attributes and section tags (a.<key>) come with labels from the dictionary
  if (group.key.startsWith("a.")) return label ?? group.label ?? t("yes");
  if (group.type === "bool") return t(group.key);
  if (group.key === "salary_min") return t("salaryValue", { amount: value });
  if (group.key === "radius") return t("radiusValue", { km: value });
  return t(`${group.key}_${value}`);
}

/** The period of the "new" switch; the drivers' search offers the other periods as a list. */
export const NEW_PERIOD = "3d";

/** The value a yes/no group is switched on with ("posted" is switched on with the "new" period). */
export const onValue = (group: FacetGroup): string =>
  group.type === "bool" ? "1" : group.key === "posted" ? NEW_PERIOD : (group.values[0]?.value ?? "1");

/** A filter of one lowest number ("salary from") picked with a slider instead of fixed steps. */
export type FacetSlider = { param: string; max: number; step: number; valueKey: "salaryValue" };

/** The groups shown as a slider; the API takes any whole number for them (app.search.params). */
const SLIDERS: Record<string, FacetSlider> = {
  salary_min: { param: "salary_min", max: 5000, step: 100, valueKey: "salaryValue" },
};

export const facetSlider = (group: FacetGroup): FacetSlider | null => SLIDERS[group.key] ?? null;
