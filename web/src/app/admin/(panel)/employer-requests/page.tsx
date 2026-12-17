import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { getEmployerRequestOptions } from "@/lib/application-options";
import { adminFetch } from "@/lib/auth";
import type { AdminEmployerRequest, Page } from "@/lib/types";

import { setEmployerRequestStatus } from "../../actions";
import { AdminPager } from "../AdminPager";
import { StatusSelect } from "../applications/StatusSelect";
import { STATUSES } from "../applications/statuses";
import { needsLine } from "./needs";

type Props = {
  searchParams: Promise<{ status?: string; due?: string; mine?: string; profession?: string; page?: string }>;
};

const EXCERPT = 140;

function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT - 1)}…` : line;
}

/** Employers asking for staff: the team's queue with statuses, who handles each one and when. */
export default async function EmployerRequestsPage({ searchParams }: Props) {
  const { status, due, mine, profession, page = "1" } = await searchParams;
  const base = "/admin/employer-requests";
  const query = new URLSearchParams({ page });
  if (status && status in STATUSES) query.set("status", status);
  if (due === "1") query.set("due", "true");
  if (mine === "1") query.set("mine", "true");
  if (profession && /^\d+$/.test(profession)) query.set("category_id", profession);
  const locale = await getAdminLocale();
  const [data, { professions }] = await Promise.all([
    adminFetch<Page<AdminEmployerRequest>>(`/admin/employer-requests?${query}`),
    getEmployerRequestOptions(locale),
  ]);

  const t = await adminT("employerRequests");
  const ta = await adminT("applications");
  const tc = await adminT("common");
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const statuses = Object.entries(STATUSES).map(([value, key]) => [value, ta(`status.${key}`)] as const);
  const noFilter = !status && due !== "1" && mine !== "1" && !profession;
  // another page of the same list: the filters in the address stay
  const pageLink = (p: number) => {
    const qs = new URLSearchParams(
      Object.entries({ status, due, mine, profession }).filter((e): e is [string, string] => !!e[1]),
    );
    qs.set("page", String(p));
    return `${base}?${qs}`;
  };

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="muted">{t("intro")}</p>

      <div className="admin-presets">
        <Link href={base} className={noFilter ? "pill pill--active" : "pill"}>
          {tc("all")}
        </Link>
        {statuses.map(([value, label]) => (
          <Link key={value} href={`${base}?status=${value}`} className={status === value ? "pill pill--active" : "pill"}>
            {label}
          </Link>
        ))}
        <Link href={`${base}?due=1`} className={due === "1" ? "pill pill--active" : "pill pill--warn"}>
          {t("due")}
        </Link>
        <Link href={`${base}?mine=1`} className={mine === "1" ? "pill pill--active" : "pill"}>
          {t("mine")}
        </Link>
      </div>

      <form className="admin-filters" action={base}>
        {status && <input type="hidden" name="status" value={status} />}
        {due === "1" && <input type="hidden" name="due" value="1" />}
        {mine === "1" && <input type="hidden" name="mine" value="1" />}
        <select name="profession" defaultValue={profession ?? ""} aria-label={t("profession")}>
          <option value="">{t("anyProfession")}</option>
          {professions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn--outline">
          {tc("find")}
        </button>
      </form>

      {data.items.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("table.date")}</th>
                <th>{t("table.company")}</th>
                <th>{t("table.contact")}</th>
                <th>{t("table.request")}</th>
                <th>{t("table.handling")}</th>
                <th>{t("table.status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className={r.due ? "row--stale" : undefined}>
                  <td className="small">
                    {dateTime.format(new Date(r.created_at))}
                    <div className="muted">
                      #{r.id} · {r.lang.toUpperCase()}
                    </div>
                    {r.notice_failed && <div className="badge badge--muted">✉ {t("noticeFailed")}</div>}
                  </td>
                  <td>
                    <Link href={`${base}/${r.id}`} className="row-link">
                      <strong>{r.company}</strong>
                    </Link>
                    <div className="muted small">{r.contact_name}</div>
                  </td>
                  <td className="small">
                    <div>
                      <a href={`tel:${r.phone}`}>{r.phone}</a> · {ta(`messenger.${r.messenger}`)}
                    </div>
                    {r.email && (
                      <div>
                        <a href={`mailto:${r.email}`}>{r.email}</a>
                      </div>
                    )}
                  </td>
                  <td className="small aliases">
                    {needsLine(r) && <strong>{needsLine(r)}</strong>}
                    {r.text && <div>{excerpt(r.text)}</div>}
                  </td>
                  <td className="small">
                    {r.assignee ? (r.assignee.name ?? r.assignee.email) : <span className="muted">{t("row.unassigned")}</span>}
                    <div className={r.due ? "stale-mark" : "muted"}>
                      {r.next_action_on ? day.format(new Date(r.next_action_on)) : t("row.noDate")}
                      {r.due && ` · ${t("dueMark")}`}
                    </div>
                  </td>
                  <td>
                    <StatusSelect
                      key={r.status}
                      id={r.id}
                      value={r.status}
                      options={statuses}
                      label={t("table.status")}
                      action={setEmployerRequestStatus}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AdminPager page={data.page} pages={data.pages} link={pageLink} />
    </>
  );
}
