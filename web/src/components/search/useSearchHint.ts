"use client";

import { useTranslations } from "next-intl";

/** The example words in a search box: the section's own ("Car, motorbike, van…" in Motor), or the
 * general ones when the search covers every section or a section has none written yet. */
export function useSearchHint(sectionKey: string | null | undefined): string {
  const t = useTranslations();
  // the section key comes from the data, so the message key is only known at run time
  const key = `search.hints.${sectionKey}` as "search.hints.empleo";
  return sectionKey && t.has(key) ? t(key) : t("home.searchPlaceholder");
}
