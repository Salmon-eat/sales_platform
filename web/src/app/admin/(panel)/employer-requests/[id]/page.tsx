import Link from "@/components/SiteLink";
import { notFound } from "next/navigation";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { ApiError } from "@/lib/api";
import { adminFetch } from "@/lib/auth";
import type { AdminEmployerRequest, StaffMember } from "@/lib/types";

import { saveEmployerRequest, setEmployerRequestStatus } from "../../../actions";
import { StatusSelect } from "../../applications/StatusSelect";
import { STATUSES } from "../../applications/statuses";
import { hasNeeds } from "../needs";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

/** One change to the request, as the API records it: codes and dates, people by name. */
type RequestEvent = {
  at: string;
  by: string | null;
  field: "status" | "assignee" | "next_action_on" | "staff_note";
  old: string | null;
  new: string | null;
};

/** One employer's request: what they asked for, how to reach them, and the team's work on it. */
export default async function EmployerRequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  let r: AdminEmployerRequest;
  let staff: StaffMember[];
  let history: RequestEvent[];
  try {
    [r, staff, history] = await Promise.all([
      adminFetch<AdminEmployerRequest>(`/admin/employer-requests/${id}`),
      adminFetch<StaffMember[]>("/admin/employer-requests/staff"),
      adminFetch<RequestEvent[]>(`/admin/employer-requests/${id}/history`),
    ]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const t = await adminT("employerRequests");
  const tl = await adminT("listings");
  const ta = await adminT("applications");
  const locale = await getAdminLocale();
  const dateTime = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
  const fmt = (iso: string) => dateTime.format(new Date(iso));
  // a plain calendar date (YYYY-MM-DD): read as UTC so it never shifts by a day
  const startDay = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const statuses = Object.entries(STATUSES).map(([value, key]) => [value, ta(`status.${key}`)] as const);
  // a history value in the admin language: a status name, a date, a person; "—" for none
  const shown = (field: RequestEvent["field"], value: string | null) => {
    if (value === null) return "—";
    if (field === "status") return ta(`status.${STATUSES[value as keyof typeof STATUSES] ?? "new"}`);
    if (field === "next_action_on") return startDay.format(new Date(value));
    return value;
  };
  const { saved } = await searchParams;

  return (
    <>
      <nav className="breadcrumbs">
        <Link href="/admin/employer-requests">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>#{r.id}</span>
      </nav>
      <div className="admin-head">
        <h1>{r.company}</h1>
        <StatusSelect
          key={r.status}
          id={r.id}
          value={r.status}
          options={statuses}
          label={t("table.status")}
          action={setEmployerRequestStatus}
        />
      </div>

      {saved && <p className="notice notice--ok">{t("detail.saved")}</p>}
      {r.notice_failed && <p className="notice">{t("noticeFailedHint")}</p>}

      <div className="app-detail">
        <section className="admin-card">
          <h2>{t("detail.request")}</h2>
          {hasNeeds(r) && (
            <dl className="app-detail__dl">
              <dt>{t("profession")}</dt>
              <dd>{r.profession ?? "—"}</dd>
              <dt>{t("detail.headcount")}</dt>
              <dd>{r.headcount ?? "—"}</dd>
              <dt>{t("detail.province")}</dt>
              <dd>{r.province ?? "—"}</dd>
              <dt>{t("detail.salary")}</dt>
              <dd>
                {r.salary_amount !== null && r.salary_period
                  ? `${money.format(r.salary_amount)} ${tl(`period.${r.salary_period}`)}`
                  : "—"}
              </dd>
              <dt>{t("detail.contract")}</dt>
              <dd>{r.contract ? tl(`contract.${r.contract}`) : "—"}</dd>
              <dt>{t("detail.startOn")}</dt>
              <dd>{r.start_on ? startDay.format(new Date(r.start_on)) : "—"}</dd>
            </dl>
          )}
          {r.requirements && (
            <>
              <h3>{t("detail.requirements")}</h3>
              <p className="app-detail__comment">{r.requirements}</p>
            </>
          )}
          {r.text && <p className="app-detail__comment">{r.text}</p>}
        </section>

        <section className="admin-card">
          <h2>{t("detail.contact")}</h2>
          <dl className="app-detail__dl">
            <dt>{t("detail.contactName")}</dt>
            <dd>{r.contact_name}</dd>
            <dt>{t("detail.phone")}</dt>
            <dd>
              <a href={`tel:${r.phone}`}>{r.phone}</a>
            </dd>
            {r.email && (
              <>
                <dt>{t("detail.email")}</dt>
                <dd>
                  <a href={`mailto:${r.email}`}>{r.email}</a>
                </dd>
              </>
            )}
            <dt>{t("detail.messenger")}</dt>
            <dd>{ta(`messenger.${r.messenger}`)}</dd>
            <dt>{t("detail.siteLang")}</dt>
            <dd>{r.lang.toUpperCase()}</dd>
            <dt>{t("detail.date")}</dt>
            <dd>{fmt(r.created_at)}</dd>
            <dt>{t("detail.consent")}</dt>
            <dd>{t("detail.consentValue", { date: fmt(r.consent_at), version: r.consent_version })}</dd>
          </dl>
        </section>

        <section className="admin-card">
          <h2>{t("detail.work")}</h2>
          <form action={saveEmployerRequest} className="listing-form">
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="was_assignee_id" value={r.assignee?.id ?? ""} />
            <input type="hidden" name="was_next_action_on" value={r.next_action_on ?? ""} />
            <input type="hidden" name="was_staff_note" value={r.staff_note ?? ""} />
            <div className="field-row">
              <label className="field">
                <span>{t("detail.assignee")}</span>
                <select name="assignee_id" defaultValue={r.assignee?.id ?? ""}>
                  <option value="">{t("detail.unassigned")}</option>
                  {/* someone switched off since still shows as the handler, so saving a note keeps them */}
                  {r.assignee && !staff.some((s) => s.id === r.assignee?.id) && (
                    <option value={r.assignee.id}>{r.assignee.name ?? r.assignee.email}</option>
                  )}
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name ?? s.email}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t("detail.nextAction")}</span>
                <input type="date" name="next_action_on" defaultValue={r.next_action_on ?? ""} />
              </label>
            </div>
            <label className="field">
              <span>{t("detail.note")}</span>
              <textarea
                name="staff_note"
                rows={5}
                maxLength={5000}
                defaultValue={r.staff_note ?? ""}
                placeholder={t("detail.notePlaceholder")}
              />
            </label>
            <div>
              <button type="submit" className="btn btn--primary">
                {t("detail.save")}
              </button>
            </div>
          </form>
        </section>

        <section className="admin-card">
          <h2>{t("history.title")}</h2>
          {history.length === 0 ? (
            <p className="muted">{t("history.empty")}</p>
          ) : (
            <ol className="person-list">
              {history.map((event, i) => (
                <li key={i}>
                  <span className="muted small">
                    {fmt(event.at)} · {event.by ?? "—"}
                  </span>
                  <div>
                    {t(`history.${event.field}`)}
                    {event.field !== "staff_note" && (
                      <>
                        : {shown(event.field, event.old)} → {shown(event.field, event.new)}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
