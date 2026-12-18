"use client";

import Link from "@/components/SiteLink";
import { useLocale, useTranslations } from "next-intl";

import { ListingCard } from "@/components/home/ListingCard";
import { asLocale } from "@/i18n/routing";
import { useListingCards } from "@/lib/listing-cards";
import { localizedPath } from "@/lib/routes";
import { forgetApplied, useApplied, useFavorites } from "@/lib/saved";

export type KeptKind = "saved" | "applied";

/** The ads this browser keeps: the saved ones, or the jobs the person answered, as cards. */
export function KeptListings({ kind }: { kind: KeptKind }) {
  const t = useTranslations("account");
  const locale = asLocale(useLocale());
  const favorites = useFavorites();
  const applied = useApplied();

  const ids = kind === "saved" ? favorites.ids : applied.entries.map((e) => e.id);
  const { loading, error, cards } = useListingCards(ids, locale);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Madrid" });

  return (
    <div className="account">
      <div>
        {ids.length === 0 ? (
          <div className="account-empty">
            <p>{t(kind === "saved" ? "emptySaved" : "emptyApplied")}</p>
            <Link href={localizedPath(locale, { type: "list", key: "work" })} className="btn btn--primary">
              {t("findJobs")}
            </Link>
          </div>
        ) : loading ? (
          <p className="muted">{t("loading")}</p>
        ) : error ? (
          <p className="notice notice--error">{t("error")}</p>
        ) : (
          <ul className="search-list">
            {ids.map((id) => {
              const card = cards.get(id);
              const entry = kind === "applied" ? applied.entries.find((e) => e.id === id) : undefined;
              return (
                <li key={id}>
                  {card ? (
                    <ListingCard listing={card} locale={locale} note={entry ? t("appliedAt", { date: date.format(new Date(entry.at)) }) : undefined} />
                  ) : (
                    <div className="account-gone">
                      <span>{t("gone")}</span>
                      <button
                        type="button"
                        className="btn btn--ghost-dark btn--sm"
                        onClick={() => (kind === "saved" ? favorites.toggle(id) : forgetApplied(id))}
                      >
                        {t("remove")}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="account-note muted">{t("localNote")}</p>
    </div>
  );
}
