/** Narrowing a long list of filter values (professions, specialities, kinds of service) by typing. */

/** Lower case without accents: "Electricista" finds "electricísta", "Водій" finds "водій". Ukrainian
 * й and ї keep their marks: they are letters of their own, not accents. */
export function foldText(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/(?<![иіИІ])[̀-ͯ]/g, "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every typed word is found somewhere in the label, in any order: "дальн вод" finds "Водій далекобійник". */
export function matchesQuery(label: string, query: string): boolean {
  const words = foldText(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const text = foldText(label);
  return words.every((word) => text.includes(word));
}

/** A list this long gets a search field; a short one is read at a glance. */
export const SEARCHABLE_FROM = 9;
