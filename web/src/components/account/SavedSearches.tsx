"use client";

import { Bell, BellOff, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteSearch, setSearchNotify } from "@/app/[locale]/search-actions";
import { asLocale } from "@/i18n/routing";
import { type SavedSearch, SEARCH_FREQUENCIES, type SearchFrequency } from "@/lib/types";

/** Searches I subscribed to, and the switch that turns off the emails. */
export function SavedSearches({ initial }: { initial: SavedSearch[] }) {
  const t = useTranslations("savedSearch");
  const locale = asLocale(useLocale());
  const router = useRouter();
  const [searches, setSearches] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Madrid" });

  if (searches.length === 0) return null;

  async function toggle(id: number, notify: boolean, frequency?: SearchFrequency) {
    const before = searches.find((s) => s.id === id);
    setBusy(true);
    setFailed(false);
    setSearches((current) =>
      current.map((s) => (s.id === id ? { ...s, notify, frequency: frequency ?? s.frequency } : s)),
    );
    if (!(await setSearchNotify(id, notify, frequency)) && before) {
      // the server kept the old choice, so the page shows it again rather than a promise it won't keep
      setSearches((current) => current.map((s) => (s.id === id ? before : s)));
      setFailed(true);
    }
    setBusy(false);
    router.refresh();
  }

  async function remove(id: number) {
    setBusy(true);
    setSearches((current) => current.filter((s) => s.id !== id));
    await deleteSearch(id);
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="saved-searches">
      <div className="home-block__head">
        <h2>{t("title")}</h2>
      </div>
      <ul className="saved-search-list">
        {searches.map((search) => (
          <li key={search.id} className="saved-search">
            <div>
              <strong>{search.title}</strong>
              <div className="muted small">
                {search.last_notified_at
                  ? t("lastTold", { date: date.format(new Date(search.last_notified_at)) })
                  : t("waitingForNew")}
              </div>
            </div>
            <button
              type="button"
              className={search.notify ? "btn btn--outline btn--sm" : "btn btn--ghost-dark btn--sm"}
              disabled={busy}
              onClick={() => toggle(search.id, !search.notify)}
            >
              {search.notify ? <Bell size={14} aria-hidden /> : <BellOff size={14} aria-hidden />}
              {search.notify ? t("on") : t("off")}
            </button>
            {search.notify && (
              <select
                className="saved-search__frequency"
                value={search.frequency}
                disabled={busy}
                aria-label={t("frequency")}
                onChange={(event) => toggle(search.id, true, event.target.value as SearchFrequency)}
              >
                {SEARCH_FREQUENCIES.map((frequency) => (
                  <option key={frequency} value={frequency}>
                    {t(`frequency_${frequency}`)}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="link-button" disabled={busy} onClick={() => remove(search.id)}>
              <Trash2 size={14} aria-hidden /> {t("remove")}
            </button>
          </li>
        ))}
      </ul>
      {failed && (
        <p className="form-error" role="alert">
          {t("notSaved")}
        </p>
      )}
      <p className="muted small">{t("hint")}</p>
    </section>
  );
}
