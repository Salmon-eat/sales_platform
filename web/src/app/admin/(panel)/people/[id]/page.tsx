import Link from "@/components/SiteLink";
import { notFound } from "next/navigation";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { ApiError } from "@/lib/api";
import { adminFetch, requireAdminPage } from "@/lib/auth";

import { blockPerson, unblockPerson } from "../../../people-actions";
import { accountState, type PersonRow } from "../person";

type Card = PersonRow & {
  listings: { id: number; title: string; status: string; created_at: string }[];
  reports: { id: number; listing_id: number; reason: string; status: string; created_at: string }[];
  company: { id: number; name: string; slug: string; status: string } | null;
};

/** One visitor: their ads, what readers reported about them, their firm; block or unblock here. */
export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  const { ok, error } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const person = await adminFetch<Card>(`/admin/people/${id}`).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const t = await adminT("people");
  const tl = await adminT("listings");
  const tr = await adminT("reports");
  const locale = await getAdminLocale();
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Madrid" });

  return (
    <section className="admin-section">
      <p>
        <Link href="/admin/people" className="text-link">
          ← {t("back")}
        </Link>
      </p>
      <header className="admin-head">
        <div>
          <h1>{person.name ?? "—"}</h1>
          <p className="muted">
            №{person.id} · {person.email ?? "—"} · {t("joined")} {day.format(new Date(person.created_at))}
          </p>
        </div>
        <span className="admin-count">{t(accountState(person))}</span>
      </header>

      {ok && <p className="notice notice--ok">{t("done")}</p>}
      {error && <p className="notice notice--error">{t("failed")}</p>}
      {person.blocked_reason && (
        <p className="notice notice--error">
          {t("blockedFor")}: {person.blocked_reason}
        </p>
      )}

      {!person.deleted &&
        (person.is_active ? (
          <form action={blockPerson} className="panel field-row">
            <input type="hidden" name="id" value={person.id} />
            <label className="field">
              <span>{t("blockReason")}</span>
              <input name="reason" required minLength={3} maxLength={200} />
            </label>
            <div>
              <button type="submit" className="btn btn--primary">
                {t("block")}
              </button>
              <p className="muted small">{t("blockHint")}</p>
            </div>
          </form>
        ) : (
          <form action={unblockPerson} className="panel">
            <input type="hidden" name="id" value={person.id} />
            <button type="submit" className="btn btn--outline">
              {t("unblock")}
            </button>
            <p className="muted small">{t("unblockHint")}</p>
          </form>
        ))}

      <h2 className="admin-subhead">{t("firm")}</h2>
      {person.company ? (
        <p>
          {person.company.name} · <span className="muted">{person.company.status}</span>
        </p>
      ) : (
        <p className="muted">{t("noFirm")}</p>
      )}

      <h2 className="admin-subhead">
        {t("ads")} ({person.ads})
      </h2>
      {person.listings.length < person.ads && (
        <p className="muted small">{t("latestOnly", { shown: person.listings.length, total: person.ads })}</p>
      )}
      {person.listings.length === 0 ? (
        <p className="muted">{t("noAds")}</p>
      ) : (
        <ul className="person-list">
          {person.listings.map((ad) => (
            <li key={ad.id}>
              <Link href={`/admin/listings/${ad.id}`} className="text-link">
                №{ad.id} {ad.title || "—"}
              </Link>{" "}
              <span className="muted small">
                · {tl(`status.${ad.status}` as "status.active")} · {day.format(new Date(ad.created_at))}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="admin-subhead">
        {t("reports")} ({person.reports_against})
      </h2>
      {person.reports.length < person.reports_against && (
        <p className="muted small">
          {t("latestOnly", { shown: person.reports.length, total: person.reports_against })}
        </p>
      )}
      {person.reports.length === 0 ? (
        <p className="muted">{t("noReports")}</p>
      ) : (
        <ul className="person-list">
          {person.reports.map((report) => (
            <li key={report.id}>
              {tr(`reason_${report.reason}` as "reason_other")} · №{report.listing_id}{" "}
              <span className="muted small">
                · {t(`report_${report.status}` as "report_new")} · {day.format(new Date(report.created_at))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
