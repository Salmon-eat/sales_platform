import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

type ContentKey = { key: string; langs: string[]; edited_at: string | null };

/** Every page text (FAQ, about, contact, legal...): which languages it has and whether the team edited it. */
export default async function ContentPage() {
  const t = await adminT("content");
  const locale = await getAdminLocale();
  const rows = await adminFetch<ContentKey[]>("/admin/content");
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Madrid" });

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
      </header>
      <table className="admin-table">
        <thead>
          <tr>
            <th>{t("key")}</th>
            <th>{t("langs")}</th>
            <th>{t("edited")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                <Link href={`/admin/content/${encodeURIComponent(row.key)}`}>{row.key}</Link>
              </td>
              <td>{row.langs.join(", ")}</td>
              <td>{row.edited_at ? day.format(new Date(row.edited_at)) : t("never")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
