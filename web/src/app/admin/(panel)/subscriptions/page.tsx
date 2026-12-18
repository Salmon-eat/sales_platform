import { Plus, X } from "lucide-react";

import Link from "@/components/SiteLink";
import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { canOpen } from "@/lib/admin-roles";
import {
  type AdminPlan,
  type AdminSubscription,
  SUBSCRIPTION_STATES,
  textIn,
} from "@/lib/admin-tariffs";
import { adminFetch, getCurrentUser } from "@/lib/auth";
import { formatMoney } from "@/lib/tariffs";

import { assignSubscription, cancelSubscription } from "../../tariffs-actions";

type Search = { status?: string; ok?: string; error?: string; field?: string };

/** Plans given by hand: payments are not open yet, so the team switches a plan on for a person or a
 * firm here. Nothing renews by itself. Staff read; admins give and cancel. */
export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const search = await searchParams;
  const state = SUBSCRIPTION_STATES.find((name) => name === search.status);
  const [t, tt, locale, user] = await Promise.all([
    adminT("subscriptions"),
    adminT("tariffs"),
    getAdminLocale(),
    getCurrentUser(),
  ]);
  const canEdit = Boolean(user && canOpen(user.role, "admin"));
  const [rows, plans] = await Promise.all([
    adminFetch<AdminSubscription[]>(
      `/admin/subscriptions?lang=${locale}${state ? `&status=${state}` : ""}`,
    ),
    canEdit ? adminFetch<AdminPlan[]>("/admin/plans") : Promise.resolve([]),
  ]);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
      new Date(`${value}T12:00:00Z`),
    );

  const errorText = () => {
    if (search.error === "field") {
      const key = `field.${search.field}` as "field.who";
      return t("badField", {
        field: t.has(key) ? t(key) : (search.field ?? ""),
      });
    }
    const key = `errors.${search.error}` as "errors.failed";
    return t.has(key) ? t(key) : t("errors.failed");
  };

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        <span className="admin-count">
          {t("total", { count: rows.length })}
        </span>
      </header>

      {search.ok && (
        <p className="notice notice--ok">
          {t(search.ok === "cancelled" ? "cancelledDone" : "assignedDone")}
        </p>
      )}
      {search.error && <p className="notice notice--error">{errorText()}</p>}

      {canEdit && (
        <form action={assignSubscription} className="panel tariff-form">
          <h2 className="tariff-form__title">{t("assign")}</h2>
          <div className="field-row">
            <label className="field">
              <span>{t("field.email")}</span>
              <input name="email" type="email" placeholder="name@example.com" />
            </label>
            <label className="field">
              <span>{t("field.company_id")}</span>
              <input name="company_id" type="number" min={1} />
            </label>
            <label className="field">
              <span>{t("field.plan_key")}</span>
              <select name="plan_key" required defaultValue="">
                <option value="" disabled>
                  {t("pickPlan")}
                </option>
                {plans
                  .filter((plan) => plan.active)
                  .map((plan) => (
                    <option key={plan.key} value={plan.key}>
                      {textIn(plan.name, locale)} ({tt(`line_${plan.line}`)})
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              <span>{t("field.months")}</span>
              <input
                name="months"
                type="number"
                min={1}
                max={24}
                defaultValue={1}
                required
              />
            </label>
            <label className="field">
              <span>{t("field.starts_on")}</span>
              <input name="starts_on" type="date" />
            </label>
            <label className="field">
              <span>{t("field.note")}</span>
              <input name="note" maxLength={200} />
            </label>
          </div>
          <p className="muted small">{t("assignHint")}</p>
          <div>
            <button type="submit" className="btn btn--primary">
              <Plus size={14} aria-hidden /> {t("assignButton")}
            </button>
          </div>
        </form>
      )}

      <nav className="admin-tabs">
        {[undefined, ...SUBSCRIPTION_STATES].map((name) => (
          <Link
            key={name ?? "all"}
            href={
              name
                ? `/admin/subscriptions?status=${name}`
                : "/admin/subscriptions"
            }
            className={
              name === state ? "admin-tab admin-tab--active" : "admin-tab"
            }
            aria-current={name === state ? "page" : undefined}
          >
            {name ? t(`status_${name}`) : t("all")}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("col.who")}</th>
              <th>{t("col.plan")}</th>
              <th>{t("col.price")}</th>
              <th>{t("col.dates")}</th>
              <th>{t("col.status")}</th>
              <th>{t("col.note")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.who ?? "—"}
                  <div className="muted small">
                    {row.user_id
                      ? t("person", { id: row.user_id })
                      : t("firm", { id: row.company_id ?? 0 })}
                  </div>
                </td>
                <td>{row.plan_name ?? row.plan_key ?? "—"}</td>
                <td>
                  {row.price === null
                    ? tt("individual")
                    : formatMoney(row.price, locale)}
                  {row.period &&
                    row.price !== null &&
                    ` / ${tt(`period_${row.period}` as "period_month")}`}
                </td>
                <td className="small">
                  {date(row.starts_on)} – {date(row.ends_on)}
                </td>
                <td>
                  <span
                    className={`badge badge--${row.status === "active" ? "active" : "pending"}`}
                  >
                    {t(`status_${row.status}`)}
                  </span>
                </td>
                <td className="small">{row.note ?? ""}</td>
                <td>
                  {canEdit && row.status === "active" && (
                    <form action={cancelSubscription}>
                      <input type="hidden" name="id" value={row.id} />
                      <button
                        type="submit"
                        className="btn btn--outline btn--sm"
                      >
                        <X size={14} aria-hidden /> {t("cancel")}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
