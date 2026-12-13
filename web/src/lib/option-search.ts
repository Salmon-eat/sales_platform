/** Finding an option of a long list by a few letters: "ali" finds Alicante, "avila" finds Ávila. */

/** lower case without accents, so "Ávila", "avila" and "ÁVILA" are one word */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase().trim();
}

/** The options the letters match: those that start with them first, then those with a word that does,
 * then any other that holds them; each group in the list's own order. No letters: the whole list. */
export function matchOptions<T extends { name: string }>(options: T[], query: string): T[] {
  const q = foldText(query);
  if (!q) return options;
  const starts: T[] = [];
  const wordStarts: T[] = [];
  const holds: T[] = [];
  for (const option of options) {
    const name = foldText(option.name);
    const at = name.indexOf(q);
    if (at === 0) starts.push(option);
    else if (at > 0 && name.split(/[\s,()/-]+/).some((word) => word.startsWith(q))) wordStarts.push(option);
    else if (at > 0) holds.push(option);
  }
  return [...starts, ...wordStarts, ...holds];
}

/** The option whose name is exactly what was typed (accents and case aside), if any */
export function exactOption<T extends { name: string }>(options: T[], query: string): T | undefined {
  const q = foldText(query);
  return q ? options.find((o) => foldText(o.name) === q) : undefined;
}
