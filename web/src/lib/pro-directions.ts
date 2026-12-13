/** The six directions a firm can use Citobazar for, and what it may want in each (master spec 1.2, 6.1).
 * The API checks the same list (app/core/pro_directions.py). */
export const PRO_DIRECTIONS = {
  drivers: ["publish", "candidates", "recruitment", "promote"],
  jobs: ["publish", "candidates", "recruitment", "promote"],
  realestate: ["publish", "enquiries", "promote"],
  motor: ["publish", "catalogue", "enquiries", "promote"],
  legal: ["publish", "enquiries", "promote"],
  services: ["publish", "enquiries", "promote"],
} as const;

export type ProDirection = keyof typeof PRO_DIRECTIONS;
export type ProNeed = (typeof PRO_DIRECTIONS)[ProDirection][number];
/** What a firm chose: direction -> its needs. */
export type ProChoice = Partial<Record<ProDirection, ProNeed[]>>;

export const PRO_DIRECTION_KEYS = Object.keys(PRO_DIRECTIONS) as ProDirection[];

/** One click on a direction (on or off) or on one of its needs; a direction stays on with no need yet. */
export function toggleDirection(choice: ProChoice, direction: ProDirection, need?: ProNeed): ProChoice {
  const next = { ...choice };
  if (!need) {
    if (direction in next) delete next[direction];
    else next[direction] = [];
    return next;
  }
  const current = next[direction] ?? [];
  const wanted = current.includes(need) ? current.filter((n) => n !== need) : [...current, need];
  // in the direction's own order, as the API keeps them
  next[direction] = (PRO_DIRECTIONS[direction] as readonly ProNeed[]).filter((n) => wanted.includes(n));
  return next;
}
