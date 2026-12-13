/** The directions a firm may choose and the needs of each, in order, as the API gives them
 * (GET /companies/directions, from app/core/pro_directions.py): the form offers what the API accepts. */
export type ProOptions = Record<string, string[]>;
/** What a firm chose: direction -> its needs. */
export type ProChoice = Record<string, string[]>;

/** One click on a direction (on or off) or on one of its needs; a direction stays on with no need yet. */
export function toggleDirection(options: ProOptions, choice: ProChoice, direction: string, need?: string): ProChoice {
  const next = { ...choice };
  if (!need) {
    if (direction in next) delete next[direction];
    else next[direction] = [];
    return next;
  }
  const current = next[direction] ?? [];
  const wanted = current.includes(need) ? current.filter((n) => n !== need) : [...current, need];
  // in the direction's own order, as the API keeps them
  next[direction] = (options[direction] ?? []).filter((n) => wanted.includes(n));
  return next;
}

/** "Motor: ads, promotion · Jobs" for the team's lists: each direction with the needs ticked in it. */
export function directionsLine(
  choice: ProChoice,
  name: (direction: string) => string,
  needName: (need: string) => string,
): string {
  return Object.entries(choice)
    .map(([direction, needs]) =>
      needs.length ? `${name(direction)}: ${needs.map(needName).join(", ")}` : name(direction),
    )
    .join(" · ");
}
