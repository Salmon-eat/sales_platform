import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch, requireAdminPage } from "@/lib/auth";
import {
  EMAIL_STATUSES,
  emailFilters,
  historyApi,
  historyHref,
  MAX_PAGE,
  MAX_QUERY,
  statusBadge,
  totalCount,
} from "@/lib/email-history";

import { AdminPager } from "../AdminPager";

type EmailRow = {
  id: number;
  kind: string;
  sender: string;
  user_id: number | null;
  to_email: string | null;
  lang: string;
  subject: string | null;
  status: string;
  attempts: number;
  error: string | null;
  created_at: string;
  next_at: string;
  sent_at: string | null;
};
type History = {
  items: EmailRow[];
  total: number;
  page: number;
  pages: number;
  counts: Record<string, number>;
};
type Search = { q?: string; kind?: string; status?: string; page?: string };

/** Every letter the site sent, queued or gave up on. Admins only: it shows addresses, and reads are journaled. */
export default async function EmailsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const t = await adminT("emails");
  const tl = await adminT("letters");
  const tc = await adminT("common");
  const locale = await getAdminLocale();
  const { kinds } = await adminFetch<{ kinds: string[] }>("/admin/letters");
  const filters = emailFilters(params, kinds);
  const { q, kind, status } = filters;
  const data = await adminFetch<History>(historyApi(filters));
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
  const kindName = (key: string) =>
    kinds.includes(key) ? tl(`kind_${key}` as "kind_code") : key;

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
      </header>

      <nav className="admin-tabs">
        <Link
          href={historyHref(filters, { status: null })}
          className={
            status === null ? "admin-tab admin-tab--active" : "admin-tab"
          }
        >
          {tc("all")} · {totalCount(data.counts)}
        </Link>
        {EMAIL_STATUSES.map((key) => (
          <Link
            key={key}
            href={historyHref(filters, { status: key })}
            className={
              status === key ? "admin-tab admin-tab--active" : "admin-tab"
            }
          >
            {t(`status_${key}`)} · {data.counts[key] ?? 0}
          </Link>
        ))}
      </nav>

      <form className="admin-filters" action="/admin/emails">
        {status && <input type="hidden" name="status" value={status} />}
        <input
          name="q"
          defaultValue={q}
          maxLength={MAX_QUERY}
          placeholder={t("searchPlaceholder")}
        />
        <select name="kind" defaultValue={kind} aria-label={t("kind")}>
          <option value="">{t("anyKind")}</option>
          {kinds.map((key) => (
            <option key={key} value={key}>
              {kindName(key)}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn--primary">
          {tc("find")}
        </button>
      </form>

      <p className="muted small">{tc("found", { count: data.total })}</p>

      {data.items.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("letter")}</th>
                <th>{t("to")}</th>
                <th>{t("status")}</th>
                <th>{t("when")}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((email) => (
                <tr key={email.id}>
                  <td>
                    {kindName(email.kind)}
                    <div className="muted small">
                      {email.subject ?? "—"} · {email.lang.toUpperCase()} ·{" "}
                      {t(`sender_${email.sender}` as "sender_noreply")}
                    </div>
                  </td>
                  <td>
                    {email.to_email ?? "—"}
                    {email.user_id && (
                      <div className="small">
                        <Link href={`/admin/people/${email.user_id}`}>
                          №{email.user_id}
                        </Link>
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${statusBadge(email.status)}`}>
                      {t(`status_${email.status}` as "status_sent")}
                    </span>
                    {email.attempts > 1 && (
                      <div className="muted small">
                        {t("attempts", { count: email.attempts })}
                      </div>
                    )}
                    {email.error && (
                      <div className="muted small">{email.error}</div>
                    )}
                  </td>
                  <td className="muted small">
                    {when.format(new Date(email.created_at))}
                    {email.sent_at && (
                      <div>
                        {t("sentAt", {
                          date: when.format(new Date(email.sent_at)),
                        })}
                      </div>
                    )}
                    {email.status === "queued" && (
                      <div>
                        {t("nextAt", {
                          date: when.format(new Date(email.next_at)),
                        })}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminPager
        page={data.page}
        pages={Math.min(data.pages, MAX_PAGE)}
        link={(p) => historyHref(filters, { page: p })}
      />
    </section>
  );
}
