import Link from "@/components/SiteLink";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { ApiError } from "@/lib/api";
import { adminFetch } from "@/lib/auth";
import { answerRows, type FormWords, hasStaffNeeds } from "@/lib/service-requests";
import {
  type AdminServiceRequest,
  SERVICE_REQUEST_STATUSES,
  type ServiceRequestStatus,
  type StaffMember,
} from "@/lib/types";

import { saveRequest, setRequestStatus } from "../../../actions";
import { StatusSelect } from "../../applications/StatusSelect";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> };

/** One change to the request, as the API records it: codes and dates, people by name. Notes and the
 * outcome are recorded without their text. */
type RequestEvent = {
  at: string;
  by: string | null;
  field: "status" | "assignee" | "next_action_on" | "staff_note" | "agreed_amount" | "outcome";
  old: string | null;
  new: string | null;
};

const TEXT_FIELDS: readonly RequestEvent["field"][] = ["staff_note", "outcome"];

/** One request to the team: what was asked, how to reach the person, and the team's work on it. */
export default async function ServiceRequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  let r: AdminServiceRequest;
  let staff: StaffMember[];
  let history: RequestEvent[];
  try {
    [r, staff, history] = await Promise.all([
      adminFetch<AdminServiceRequest>(`/admin/requests/${id}`),
      adminFetch<StaffMember[]>("/admin/requests/staff"),
      adminFetch<RequestEvent[]>(`/admin/requests/${id}/history`),
    ]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const t = await adminT("requests");
  const tl = await adminT("listings");
  const ta = await adminT("applications");
  const locale = await getAdminLocale();
  const ts = await getTranslations({ locale, namespace: "specialists.directions" });
  const { specialists } = await getMessages({ locale });
  const own = specialists.directions[r.direction] as { need?: string; needs?: Record<string, string> };
  const words: FormWords = { fields: specialists.fields, options: specialists.options, need: own.need, needs: own.needs };
  const answers = answerRows(r.answers, words);
  const dateTime = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
  const fmt = (iso: string) => dateTime.format(new Date(iso));
  // a plain calendar date (YYYY-MM-DD): read as UTC so it never shifts by a day
  const startDay = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const statuses = SERVICE_REQUEST_STATUSES.map((value) => [value, t(`status.${value}`)] as const);
  // a history value in the admin language: a status name, a date, a sum, a person; "—" for none
  const shown = (field: RequestEvent["field"], value: string | null) => {
    if (value === null) return "—";
    if (field === "status") {
      return (SERVICE_REQUEST_STATUSES as readonly string[]).includes(value)
        ? t(`status.${value as ServiceRequestStatus}`)
        : value;
    }
    if (field === "next_action_on") return startDay.format(new Date(value));
    if (field === "agreed_amount") return money.format(Number(value));
    return value;
  };
  const { saved } = await searchParams;

  return (
    <>
      <nav className="breadcrumbs">
        <Link href="/admin/requests">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>#{r.id}</span>
      </nav>
      <div className="admin-head">
        <h1>
          <span className="badge">{ts(`${r.direction}.name`)}</span> {r.company ?? r.contact_name}
        </h1>
        <StatusSelect
          key={r.status}
          id={r.id}
          value={r.status}
          options={statuses}
          label={t("table.status")}
          action={setRequestStatus}
        />
      </div>

      {saved && <p className="notice notice--ok">{t("detail.saved")}</p>}
      {r.notice_failed && <p className="notice">{t("noticeFailedHint")}</p>}

      <div className="app-detail">
        <section className="admin-card">
          <h2>{t("detail.request")}</h2>
          {hasStaffNeeds(r) && (
            <dl className="app-detail__dl">
              <dt>{t("profession")}</dt>
              <dd>{r.profession ?? "—"}</dd>
              <dt>{t("detail.headcount")}</dt>
              <dd>{r.headcount ?? "—"}</dd>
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
          {answers.length > 0 && (
            <>
              <h3>{t("detail.answers")}</h3>
              <dl className="app-detail__dl">
                {answers.map(([label, value]) => (
                  <Fragment key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </Fragment>
                ))}
              </dl>
            </>
          )}
          <dl className="app-detail__dl">
            <dt>{t("detail.province")}</dt>
            <dd>{r.province ?? "—"}</dd>
          </dl>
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
            {r.company && (
              <>
                <dt>{t("detail.company")}</dt>
                <dd>{r.company}</dd>
              </>
            )}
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
          <form action={saveRequest} className="listing-form">
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="was_assignee_id" value={r.assignee?.id ?? ""} />
            <input type="hidden" name="was_next_action_on" value={r.next_action_on ?? ""} />
            <input type="hidden" name="was_staff_note" value={r.staff_note ?? ""} />
            <input type="hidden" name="was_agreed_amount" value={r.agreed_amount ?? ""} />
            <input type="hidden" name="was_outcome" value={r.outcome ?? ""} />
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
              <label className="field">
                <span>{t("detail.agreed")}</span>
                <input
                  type="number"
                  name="agreed_amount"
                  min={0}
                  max={10000000}
                  step={1}
                  inputMode="numeric"
                  defaultValue={r.agreed_amount ?? ""}
                />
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
            <label className="field">
              <span>{t("detail.outcome")}</span>
              <textarea
                name="outcome"
                rows={3}
                maxLength={5000}
                defaultValue={r.outcome ?? ""}
                placeholder={t("detail.outcomePlaceholder")}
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
                    {!TEXT_FIELDS.includes(event.field) && (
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
