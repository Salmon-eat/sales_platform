import type { PayPeriod, SalaryBasis } from "./types";

// spec §5: hour × 160, day × 21.7, week × 4.33; a per-trip pay has no honest monthly figure
const MONTHLY_FACTOR: Partial<Record<PayPeriod, number>> = { hour: 160, day: 21.7, week: 4.33, month: 1 };

/** The periods a vacancy can be paid by, in the order the form offers them. */
export const PAY_PERIODS: PayPeriod[] = ["month", "week", "day", "hour", "trip"];

/** The periods a vacancy of this trade offers: per trip only where the work goes by trips (drivers,
 * couriers; the category's pays_per_trip, the API checks the same). */
export function payPeriodsFor(paysPerTrip: boolean): PayPeriod[] {
  return paysPerTrip ? PAY_PERIODS : PAY_PERIODS.filter((p) => p !== "trip");
}

/** The period still valid for the trade, or null: never swapped silently, since €40 a trip is no €40 a month. */
export function keptPeriod(chosen: PayPeriod, periods: PayPeriod[]): PayPeriod | null {
  return periods.includes(chosen) ? chosen : null;
}

/** The short suffix after an amount ("/h", "/trip"), from the "listing" messages. */
export const PER_KEY = {
  month: "perMonth",
  week: "perWeek",
  day: "perDay",
  hour: "perHour",
  trip: "perTrip",
} as const satisfies Record<PayPeriod, string>;

/** The period in words ("per hour"), from the "listing" messages. */
export const UNIT_KEY = {
  month: "unitMonth",
  week: "unitWeek",
  day: "unitDay",
  hour: "unitHour",
  trip: "unitTrip",
} as const satisfies Record<PayPeriod, string>;

/** "gross" / "net" next to a salary, from the "listing" messages. */
export const BASIS_KEY = { gross: "salaryGross", net: "salaryNet" } as const satisfies Record<SalaryBasis, string>;

/** The monthly figure the "salary from" filter uses (the API counts it the same way); null for a
 * per-trip pay or no amount. */
export function monthlyAmount(amount: number | null, period: PayPeriod | null | undefined): number | null {
  const factor = period ? MONTHLY_FACTOR[period] : undefined;
  return amount === null || factor === undefined ? null : Math.round(amount * factor);
}
