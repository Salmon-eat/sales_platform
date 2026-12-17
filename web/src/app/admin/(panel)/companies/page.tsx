import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";
import { directionsLine, type ProChoice } from "@/lib/pro-directions";
import { companyPath } from "@/lib/routes";

import { setCompanyVerified } from "../../companies-actions";
import { AdminPager } from "../AdminPager";

type Firm = {
  id: number;
  name: string;
  slug: string;
  status: "pending" | "active" | "rejected" | "hidden";
  is_verified: boolean;
  verified_at: string | null;
  owner_name: string | null;
  directions: ProChoice;
  contact_name: string | null;
  updated_at: string;
};

type FirmsPage = { items: Firm[]; total: number; page: number; pages: number };

const FILTERS = ["all", "unverified", "verified"] as const;
type Filter = (typeof FILTERS)[number];

/** Firms and their check (master spec 1.2, 12.5): only a checked firm's ads show as a business's, and
 * the team can take the check back. The check is not PRO: nothing here is paid. */
export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string; page?: string; error?: string }>;
}) {
  const { show, q, page, error } = await searchParams;
  const filter: Filter = FILTERS.includes(show as Filter) ? (show as Filter) : "all";
  const t = await adminT("companies");
  const tm = await adminT("moderation");
  const locale = await getAdminLocale();
  const query = new URLSearchParams();
  if (filter !== "all") query.set("verified", String(filter === "verified"));
  if (q) query.set("q", q);
  // only a whole page number reaches the API; anything else is the first page
  const asked = Number(page);
  const current = Number.isSafeInteger(asked) && asked > 0 ? asked : 1;
  query.set("page", String(current));
  const data = await adminFetch<FirmsPage>(`/admin/companies?${query}`);
  const firms = data.items;
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Madrid" });
  const kept = { ...(filter !== "all" && { show: filter }), ...(q && { q }) };
  const pageLink = (n: number) => `/admin/companies?${new URLSearchParams({ ...kept, page: String(n) })}`;
  const back = new URLSearchParams({ ...kept, page: String(current) }).toString();

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        <span className="admin-count">{t("total", { count: data.total })}</span>
      </header>

      {error && <p className="notice notice--error">{t("failed")}</p>}

      <form className="panel field-row" action="/admin/companies">
        <label className="field">
          <span>{t("show")}</span>
          <select name="show" defaultValue={filter}>
            {FILTERS.map((value) => (
              <option key={value} value={value}>
                {t(`filter_${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("search")}</span>
          <input name="q" defaultValue={q ?? ""} maxLength={100} />
        </label>
        <button type="submit" className="btn btn--outline">
          {t("apply")}
        </button>
      </form>

      {firms.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("name")}</th>
              <th>{t("status")}</th>
              <th>{t("directions")}</th>
              <th>{t("contact")}</th>
              <th>{t("check")}</th>
            </tr>
          </thead>
          <tbody>
            {firms.map((firm) => (
              <tr key={firm.id}>
                <td>
                  {firm.status === "active" ? (
                    <Link href={companyPath("es", firm.slug)} target="_blank">
                      {firm.name}
                    </Link>
                  ) : (
                    firm.name
                  )}
                </td>
                <td>{t(`status_${firm.status}`)}</td>
                <td>
                  {directionsLine(
                    firm.directions,
                    (key) => tm(`dir_${key}` as "dir_motor"),
                    (need) => tm(`need_${need}` as "need_publish"),
                  ) || "—"}
                </td>
                <td>{[firm.contact_name, firm.owner_name].filter(Boolean).join(" · ") || "—"}</td>
                <td>
                  <form action={setCompanyVerified}>
                    <input type="hidden" name="id" value={firm.id} />
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="verified" value={String(!firm.is_verified)} />
                    {firm.is_verified && firm.verified_at && (
                      <span className="muted small">{t("verifiedOn", { date: day.format(new Date(firm.verified_at)) })} </span>
                    )}
                    <button type="submit" className={firm.is_verified ? "link-button link-button--danger" : "btn btn--primary btn--sm"}>
                      {firm.is_verified ? t("unverify") : t("verify")}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <AdminPager page={data.page} pages={data.pages} link={pageLink} />
    </section>
  );
}
