"use client";

import { X } from "lucide-react";
import Link from "@/components/SiteLink";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { useAdPrice } from "@/components/home/card-basics";
import { asLocale } from "@/i18n/routing";
import { prefixed } from "@/lib/routes";
import { useCompare } from "@/lib/saved";
import type { CompareItem } from "@/lib/types";

type Loaded = { key: string; items: CompareItem[] } | { key: string; error: true };

/** The bar at the bottom while ads are picked, and the table that opens from it. */
export function CompareBar() {
  const t = useTranslations("compare");
  const locale = asLocale(useLocale());
  const { ids, toggle, clear } = useCompare();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const key = ids.join(",");

  useEffect(() => {
    if (!open || ids.length < 2) return;
    const controller = new AbortController();
    fetch(`/v1/listings/compare?ids=${key}&lang=${locale}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<CompareItem[]>) : Promise.reject(new Error(String(res.status)))))
      .then((items) => setLoaded({ key, items }))
      .catch((error: Error) => {
        if (error.name !== "AbortError") setLoaded({ key, error: true });
      });
    return () => controller.abort();
  }, [open, key, locale, ids.length]);

  function show() {
    setOpen(true);
    // the browser's own modal: focus moves in and stays there, Escape closes, focus comes back after
    dialog.current?.showModal();
  }

  if (ids.length === 0) return null;
  // a result for another set of ads (one was just removed) is never shown
  const current = loaded && loaded.key === key ? loaded : null;
  const items = current && "items" in current ? current.items : [];

  return (
    <>
      <div className="compare-bar" role="region" aria-label={t("title")}>
        <button type="button" className="btn btn--primary btn--sm" onClick={show}>
          {t("open", { count: ids.length })}
        </button>
        <button type="button" className="link-button" onClick={clear}>
          {t("clear")}
        </button>
      </div>
      <dialog ref={dialog} className="compare-dialog" aria-label={t("title")} onClose={() => setOpen(false)}>
        {open && (
          <>
            <header className="compare-dialog__head">
              <h2>{t("title")}</h2>
              <button type="button" className="link-button" onClick={() => dialog.current?.close()} aria-label={t("close")}>
                <X size={20} aria-hidden />
              </button>
            </header>
            {ids.length < 2 ? (
              <p className="muted">{t("pickMore")}</p>
            ) : current && "error" in current ? (
              <p className="form-error" role="alert">
                {t("failed")}
              </p>
            ) : !current ? (
              <p className="muted" aria-busy>
                …
              </p>
            ) : (
              <>
                {items.length < ids.length && <p className="muted small">{t("gone")}</p>}
                <CompareTable items={items} locale={locale} onRemove={(id) => toggle(id)} />
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}

/** Ads as columns; one row per characteristic any of them has, in the order they first appear. */
function CompareTable({
  items,
  locale,
  onRemove,
}: {
  items: CompareItem[];
  locale: ReturnType<typeof asLocale>;
  onRemove: (id: number) => void;
}) {
  const t = useTranslations("compare");
  const rows = new Map<string, string>();
  for (const item of items) for (const a of item.attributes) if (!rows.has(a.key)) rows.set(a.key, a.label);

  return (
    <div className="compare-table__wrap">
      <table className="compare-table">
        <thead>
          <tr>
            <th scope="col" />
            {items.map((item) => (
              <th key={item.card.id} scope="col">
                {item.card.photo && <img src={item.card.photo} alt="" loading="lazy" />}
                <Link href={prefixed(locale, item.card.path)} className="text-link">
                  {item.card.title}
                </Link>
                <button type="button" className="link-button small" onClick={() => onRemove(item.card.id)}>
                  {t("remove")}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t("price")}</th>
            {items.map((item) => (
              <td key={item.card.id}>
                <Price item={item} locale={locale} />
              </td>
            ))}
          </tr>
          {[...rows].map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {items.map((item) => {
                const value = item.attributes.find((a) => a.key === key);
                return <td key={item.card.id}>{value ? value.values.join(", ") || "✓" : "—"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Price({ item, locale }: { item: CompareItem; locale: ReturnType<typeof asLocale> }) {
  const { money, per } = useAdPrice(item.card, locale);
  return (
    <>
      {money}
      {per && <small> {per}</small>}
    </>
  );
}
