import { SpecialistsCard } from "@/components/specialists/SpecialistsCard";
import type { Locale } from "@/i18n/routing";
import { getRequestDirections, orFallback } from "@/lib/api";
import { directionOfPage } from "@/lib/specialists";

/** The phone's block of specialists between the results (the right column is not there on a phone);
 * nothing while the page's direction takes no requests. */
export async function SpecialistsInline({ page, locale }: { page: string; locale: Locale }) {
  const direction = directionOfPage(await orFallback(getRequestDirections(), []), page);
  if (!direction) return null;
  return (
    <li className="specialists-inline">
      <SpecialistsCard direction={direction} locale={locale} compact />
    </li>
  );
}
