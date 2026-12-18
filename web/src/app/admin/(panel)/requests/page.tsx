import { getMessages, getTranslations } from "next-intl/server";

import Link from "@/components/SiteLink";
import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { getProvinces, orFallback } from "@/lib/api";
import { getEmployerRequestOptions } from "@/lib/application-options";
import { adminFetch, getCurrentUser } from "@/lib/auth";
import { needOf, summaryLine } from "@/lib/service-requests";
import {
  type AdminRequestDirection,
  type AdminServiceRequest,
  type DirectionKey,
  type Page,
  SERVICE_REQUEST_STATUSES,
  type StaffMember,
} from "@/lib/types";

import { setRequestStatus, switchRequestDirection } from "../../actions";
import { AdminPager } from "../AdminPager";
import { StatusSelect } from "../applications/StatusSelect";

type Filters = {
  direction?: string;
  status?: string;
  need?: string;
  assignee?: string;
  province?: string;
  profession?: string;
  from?: string;
  to?: string;
  due?: string;
  mine?: string;
};
type Props = { searchParams: Promise<Filters & { page?: string }> };

const EXCERPT = 140;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d+$/;

function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT - 1)}…` : line;
}

/** The query the API is asked with: only values it can take, so a hand-edited address cannot break it. */
function apiQuery(f: Filters, directions: readonly string[], page: string): URLSearchParams {
  const query = new URLSearchParams({ page: ID.test(page) ? page : "1" });
  if (f.direction && directions.includes(f.direction)) query.set("direction", f.direction);
  if (f.status && (SERVICE_REQUEST_STATUSES as readonly string[]).includes(f.status)) query.set("status", f.status);
  if (f.need && /^[a-z_]{1,20}$/.test(f.need)) query.set("need", f.need);
  if (f.assignee && ID.test(f.assignee)) query.set("assignee_id", f.assignee);
  if (f.province && ID.test(f.province)) query.set("province_id", f.province);
  if (f.profession && ID.test(f.profession)) query.set("category_id", f.profession);
  if (f.from && DAY.test(f.from)) query.set("created_from", f.from);
  if (f.to && DAY.test(f.to)) query.set("created_to", f.to);
  if (f.due === "1") query.set("due", "true");
  if (f.mine === "1") query.set("mine", "true");
  return query;
}

/** Requests to the Citobazar team: one queue of every direction, with statuses, who handles each one and
 * when, the filters of the client's spec (§10), and the directions the site takes requests for. */
export default async function RequestsPage({ searchParams }: Props) {
  const { page = "1", ...filters } = await searchParams;
  const base = "/admin/requests";
  const locale = await getAdminLocale();
  const directionsShown = await adminFetch<AdminRequestDirection[]>("/admin/request-directions");
  const keys = directionsShown.map((d) => d.key);
  const [data, staff, provinces, { professions }, messages, user] = await Promise.all([
    adminFetch<Page<AdminServiceRequest>>(`/admin/requests?${apiQuery(filters, keys, page)}`),
    adminFetch<StaffMember[]>("/admin/requests/staff"),
    orFallback(getProvinces(locale), []),
    getEmployerRequestOptions(locale),
    getMessages({ locale }),
    getCurrentUser(),
  ]);
  const t = await adminT("requests");
  const ta = await adminT("applications");
  const tc = await adminT("common");
  const ts = await getTranslations({ locale, namespace: "specialists.directions" });
  const isAdmin = user?.role === "admin";
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const statuses = SERVICE_REQUEST_STATUSES.map((value) => [value, t(`status.${value}`)] as const);
  const directionName = (key: DirectionKey) => ts(`${key}.name`);
  // a direction's kinds of request, in the words of the site's form
  const needsOf = (key: DirectionKey): [string, string][] => {
    const needs = (messages.specialists.directions[key] as { needs?: Record<string, string> }).needs;
    return needs ? Object.entries(needs) : [];
  };
  const chosen = keys.find((k) => k === filters.direction);
  const needLabel = (r: AdminServiceRequest) => (need: string) =>
    Object.fromEntries(needsOf(r.direction))[need] ?? need;
  const shown = Object.entries(filters).filter((e): e is [string, string] => !!e[1]);
  const noFilter = shown.length === 0;
  // another page of the same list: the filters in the address stay
  const pageLink = (p: number) => `${base}?${new URLSearchParams([...shown, ["page", String(p)]])}`;

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="muted">{t("intro")}</p>

      <section className="admin-card request-directions">
        <h2>{t("directions.title")}</h2>
        <p className="muted small">{isAdmin ? t("directions.hint") : t("directions.adminOnly")}</p>
        <ul className="request-directions__list">
          {directionsShown.map((d) => (
            <li key={d.key}>
              <strong>{directionName(d.key)}</strong>
              <span className={d.is_enabled ? "badge badge--ok" : "badge badge--muted"}>
                {d.is_enabled ? t("directions.on") : t("directions.off")}
              </span>
              {isAdmin && (
                <form action={switchRequestDirection}>
                  <input type="hidden" name="key" value={d.key} />
                  <input type="hidden" name="is_enabled" value={String(!d.is_enabled)} />
                  <button type="submit" className="btn btn--outline btn--small">
                    {d.is_enabled ? t("directions.switchOff") : t("directions.switchOn")}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="admin-presets">
        <Link href={base} className={noFilter ? "pill pill--active" : "pill"}>
          {tc("all")}
        </Link>
        {directionsShown.map((d) => (
          <Link
            key={d.key}
            href={`${base}?direction=${d.key}`}
            className={filters.direction === d.key && shown.length === 1 ? "pill pill--active" : "pill"}
          >
            {directionName(d.key)}
          </Link>
        ))}
        <Link href={`${base}?due=1`} className={filters.due === "1" ? "pill pill--active" : "pill pill--warn"}>
          {t("due")}
        </Link>
        <Link href={`${base}?mine=1`} className={filters.mine === "1" ? "pill pill--active" : "pill"}>
          {t("mine")}
        </Link>
      </div>

      <form className="admin-filters" action={base}>
        {filters.due === "1" && <input type="hidden" name="due" value="1" />}
        {filters.mine === "1" && <input type="hidden" name="mine" value="1" />}
        <select name="direction" defaultValue={filters.direction ?? ""} aria-label={t("filters.direction")}>
          <option value="">{t("filters.anyDirection")}</option>
          {directionsShown.map((d) => (
            <option key={d.key} value={d.key}>
              {directionName(d.key)}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={filters.status ?? ""} aria-label={t("filters.status")}>
          <option value="">{t("filters.anyStatus")}</option>
          {statuses.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {/* the kinds of request are the chosen direction's own; the staff direction has professions */}
        {chosen === "staff" ? (
          <select name="profession" defaultValue={filters.profession ?? ""} aria-label={t("profession")}>
            <option value="">{t("anyProfession")}</option>
            {professions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          chosen &&
          needsOf(chosen).length > 0 && (
            <select name="need" defaultValue={filters.need ?? ""} aria-label={t("filters.need")}>
              <option value="">{t("filters.anyNeed")}</option>
              {needsOf(chosen).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )
        )}
        <select name="assignee" defaultValue={filters.assignee ?? ""} aria-label={t("filters.assignee")}>
          <option value="">{t("filters.anyAssignee")}</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name ?? s.email}
            </option>
          ))}
        </select>
        <select name="province" defaultValue={filters.province ?? ""} aria-label={t("filters.province")}>
          <option value="">{t("filters.anyProvince")}</option>
          {provinces.flatMap((p) =>
            p.id ? [
              <option key={p.id} value={p.id}>
                {p.name}
              </option>,
            ] : [],
          )}
        </select>
        <label className="admin-filters__date">
          {t("filters.from")} <input type="date" name="from" defaultValue={filters.from ?? ""} />
        </label>
        <label className="admin-filters__date">
          {t("filters.to")} <input type="date" name="to" defaultValue={filters.to ?? ""} />
        </label>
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
              {data.items.map((r) => {
                const line = summaryLine(r, needLabel(r));
                return (
                  <tr key={r.id} className={r.due ? "row--stale" : undefined}>
                    <td className="small">
                      {dateTime.format(new Date(r.created_at))}
                      <div className="muted">
                        #{r.id} · {r.lang.toUpperCase()}
                      </div>
                      {r.notice_failed && <div className="badge badge--muted">✉ {t("noticeFailed")}</div>}
                    </td>
                    <td>
                      <span className="badge">{directionName(r.direction)}</span>
                      <Link href={`${base}/${r.id}`} className="row-link">
                        <strong>{r.company ?? r.contact_name}</strong>
                      </Link>
                      {r.company && <div className="muted small">{r.contact_name}</div>}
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
                      {line && <strong>{line}</strong>}
                      {r.text && <div>{excerpt(r.text)}</div>}
                      {!line && needOf(r) === null && !r.text && <span className="muted">—</span>}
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
                        action={setRequestStatus}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <AdminPager page={data.page} pages={data.pages} link={pageLink} />
    </>
  );
}
