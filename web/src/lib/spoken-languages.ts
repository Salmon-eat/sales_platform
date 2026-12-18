import type { Taxonomy } from "@/lib/types";

/** A language people speak, named in the page language ("Іспанська"), for a CV row. */
export type SpokenLanguage = { value: string; name: string };

/** The field whose options are the shared list of spoken languages (api seeds/spoken_languages.json):
 * every language field carries the same list, the team's language is always there. */
const LANGUAGE_FIELD = "team_language";

/** The shared list, in the client's order, from the taxonomy the page already has: no list of
 * languages is written in the web app. Empty when the taxonomy could not be read. */
export function spokenLanguages(taxonomy: Taxonomy): SpokenLanguage[] {
  for (const section of taxonomy.sections) {
    const field = section.attributes?.find((a) => a.key === LANGUAGE_FIELD);
    if (field) return field.options.map((o) => ({ value: o.value, name: o.name ?? o.label }));
  }
  return [];
}

/** A language's name; its code when the list does not know it (never a blank chip). */
export function languageName(list: SpokenLanguage[], code: string): string {
  return list.find((l) => l.value === code)?.name ?? code;
}

/** The CV's languages in the list's order (what the person ticked first does not matter). */
export function inListOrder<T>(list: SpokenLanguage[], chosen: Partial<Record<string, T>>): [string, T][] {
  const rank = (code: string) => {
    const i = list.findIndex((l) => l.value === code);
    return i < 0 ? list.length : i;
  };
  return (Object.entries(chosen) as [string, T][])
    .filter(([, level]) => level !== undefined)
    .sort(([a], [b]) => rank(a) - rank(b));
}
