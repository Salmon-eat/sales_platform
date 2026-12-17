import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch, requireAdminPage } from "@/lib/auth";

import { AdminPager } from "../AdminPager";
import { accountState, type PersonRow } from "./person";

type Found = { items: PersonRow[]; total: number; page: number; pages: number };
type Search = { q?: string; state?: string; page?: string };

const STATES = ["all", "active", "blocked", "deleted"] as const;
// the API's own limits for the search text and the page number
const MAX_QUERY = 100;
const MAX_PAGE = 1000;

/** Site visitors: find a person by email, name or number. Admins only, every look is journaled. */
export default async function PeoplePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdminPage();
  const params = await searchParams;
  const t = await adminT("people");
  const tc = await adminT("common");
  const locale = await getAdminLocale();
  const state = STATES.find((s) => s === params.state) ?? "all";
  const page = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(params.page)) || 1));
  // by characters, as the API counts them, so an emoji is never cut in half
  const q = Array.from(params.q ?? "").slice(0, MAX_QUERY).join("");
  const query = (extra: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries({ q, state, ...extra })) {
      if (value && !(key === "state" && value === "all")) qs.set(key, value);
    }
    return `/admin/people${qs.size ? `?${qs}` : ""}`;
  };
  const data = await adminFetch<Found>(
    `/admin/people?${new URLSearchParams({ q, state, page: String(page) })}`,
  );
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Madrid" });

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
      </header>

      <nav className="admin-tabs">
        {STATES.map((key) => (
          <Link
            key={key}
            href={query({ state: key })}
            className={state === key ? "admin-tab admin-tab--active" : "admin-tab"}
          >
            {t(`state_${key}`)}
          </Link>
        ))}
      </nav>

      <form className="admin-filters" action="/admin/people">
        {state !== "all" && <input type="hidden" name="state" value={state} />}
        <input name="q" defaultValue={q} maxLength={MAX_QUERY} placeholder={t("searchPlaceholder")} />
        <button type="submit" className="btn btn--primary">
          {tc("find")}
        </button>
      </form>

      <p className="muted small">{tc("found", { count: data.total })}</p>

      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("person")}</th>
              <th>{t("joined")}</th>
              <th>{t("lastLogin")}</th>
              <th className="num">{t("ads")}</th>
              <th className="num">{t("reports")}</th>
              <th>{t("account")}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((person) => (
              <tr key={person.id} className={person.is_active && !person.deleted ? undefined : "row--muted"}>
                <td>
                  <Link href={`/admin/people/${person.id}`} className="table-title">
                    {person.name ?? "—"}
                  </Link>
                  <div className="muted small">
                    №{person.id} · {person.email ?? "—"}
                  </div>
                </td>
                <td>{day.format(new Date(person.created_at))}</td>
                <td>{person.last_login_at ? day.format(new Date(person.last_login_at)) : "—"}</td>
                <td className="num">{person.ads}</td>
                <td className="num">{person.reports_against}</td>
                <td>{t(accountState(person))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdminPager page={data.page} pages={Math.min(data.pages, MAX_PAGE)} link={(p) => query({ page: String(p) })} />
    </section>
  );
}

