import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

type OtherProfession = { name: string; count: number; listing_ids: number[]; last_at: string };

/** Trades people typed in "Other", most frequent first: what the catalogue is missing. Read only. */
export default async function OtherProfessionsPage() {
  const t = await adminT("otherProfessions");
  const locale = await getAdminLocale();
  const rows = await adminFetch<OtherProfession[]>("/admin/other-professions");
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Madrid" });

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        <span className="admin-count">{t("total", { count: rows.length })}</span>
      </header>

      {rows.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("name")}</th>
              <th>{t("count")}</th>
              <th>{t("last")}</th>
              <th>{t("ads")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name.toLowerCase()}>
                <td>{row.name}</td>
                <td>{row.count}</td>
                <td>{day.format(new Date(row.last_at))}</td>
                <td>
                  {row.listing_ids.map((id, index) => (
                    <span key={id}>
                      {index > 0 && ", "}
                      <Link href={`/admin/listings/${id}`}>#{id}</Link>
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
