import { Send } from "lucide-react";

import Link from "@/components/SiteLink";
import { LOCALES } from "@/i18n/routing";
import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch, requireAdminPage } from "@/lib/auth";

import {
  deleteCampaign,
  saveCampaign,
  sendCampaign,
  testCampaign,
} from "../../campaigns-actions";

type Campaign = {
  id: number;
  lang: string;
  subject: string;
  title: string;
  body: string;
  button_label: string | null;
  button_url: string | null;
  status: "draft" | "sent";
  recipients: number;
  created_at: string;
  sent_at: string | null;
};
/** The draft as previewed: its version, language and reach. The send box shows only these, and sending
 * names the version, so a draft changed since is refused instead of reaching other people. */
type Preview = {
  subject: string;
  html: string;
  text: string;
  version: string;
  lang: string;
  audience: number;
};

/** Newsletter campaigns from info@ to everybody who said yes to news and offers. Admins only. */
export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; ok?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { id, ok, error } = await searchParams;
  const t = await adminT("campaigns");
  const locale = await getAdminLocale();
  const opened = /^\d+$/.test(id ?? "") ? id : null;
  // the list, the open campaign and its preview do not wait for each other; a missing one is null
  const [list, open, preview] = await Promise.all([
    adminFetch<Campaign[]>("/admin/campaigns"),
    opened
      ? adminFetch<Campaign>(`/admin/campaigns/${opened}`).catch(() => null)
      : null,
    opened
      ? adminFetch<Preview>(`/admin/campaigns/${opened}/preview`).catch(
          () => null,
        )
      : null,
  ]);
  const draft = open === null || open.status === "draft";
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        {open && (
          <Link href="/admin/campaigns" className="btn btn--outline btn--sm">
            {t("new")}
          </Link>
        )}
      </header>

      {ok && <p className="notice notice--ok">{t(`ok_${ok}` as "ok_saved")}</p>}
      {error && (
        <p className="notice notice--error">
          {t(`error_${error}` as "error_failed")}
        </p>
      )}

      {draft ? (
        <form action={saveCampaign} className="post-form">
          {open && <input type="hidden" name="id" value={open.id} />}
          <h2 className="admin-subhead">{open ? t("editing") : t("new")}</h2>
          <div className="field-row">
            <label className="field">
              <span>{t("lang")}</span>
              <select name="lang" defaultValue={open?.lang ?? "es"}>
                {LOCALES.map((code) => (
                  <option key={code} value={code}>
                    {code.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("subject")}</span>
              <input
                name="subject"
                required
                maxLength={300}
                defaultValue={open?.subject ?? ""}
              />
            </label>
          </div>
          <label className="field">
            <span>{t("heading")}</span>
            <input
              name="title"
              required
              maxLength={300}
              defaultValue={open?.title ?? ""}
            />
          </label>
          <label className="field">
            <span>{t("body")}</span>
            <textarea
              name="body"
              required
              rows={10}
              maxLength={5000}
              defaultValue={open?.body ?? ""}
              placeholder={t("bodyHint")}
            />
          </label>
          <div className="field-row">
            <label className="field">
              <span>{t("buttonLabel")}</span>
              <input
                name="button_label"
                maxLength={100}
                defaultValue={open?.button_label ?? ""}
              />
            </label>
            <label className="field">
              <span>{t("buttonUrl")}</span>
              <input
                name="button_url"
                maxLength={500}
                pattern="(https://|/[^/]).*"
                defaultValue={open?.button_url ?? ""}
                placeholder={t("buttonUrlHint")}
              />
            </label>
          </div>
          <div className="admin-row-actions">
            <button type="submit" className="btn btn--primary">
              {open ? t("save") : t("create")}
            </button>
            {open && (
              <button
                type="submit"
                formAction={deleteCampaign}
                formNoValidate
                className="link-button"
              >
                {t("delete")}
              </button>
            )}
          </div>
        </form>
      ) : (
        <p className="notice notice--ok">
          {t("sentSummary", {
            count: open.recipients,
            date: when.format(new Date(open.sent_at!)),
          })}
        </p>
      )}

      {open && preview && (
        <>
          <div className="letter-bar">
            <p>
              <span className="muted">{t("subject")}:</span>{" "}
              <strong>{preview.subject}</strong>
            </p>
            <form action={testCampaign}>
              <input type="hidden" name="id" value={open.id} />
              <button type="submit" className="btn btn--outline">
                <Send size={14} aria-hidden /> {t("sendTest")}
              </button>
            </form>
          </div>
          <div className="letter-previews">
            <figure>
              <figcaption className="muted">{t("desktop")}</figcaption>
              <iframe
                title={t("desktop")}
                srcDoc={preview.html}
                sandbox=""
                className="letter-frame"
              />
            </figure>
            <figure>
              <figcaption className="muted">{t("phone")}</figcaption>
              <iframe
                title={t("phone")}
                srcDoc={preview.html}
                sandbox=""
                className="letter-frame letter-frame--phone"
              />
            </figure>
          </div>

          {draft && (
            <form action={sendCampaign} className="panel campaign-send">
              <input type="hidden" name="id" value={open.id} />
              <input type="hidden" name="version" value={preview.version} />
              <p>
                {t("audience", {
                  count: preview.audience,
                  lang: preview.lang.toUpperCase(),
                })}
              </p>
              <label className="check">
                <input type="checkbox" name="confirm" value="yes" required />{" "}
                {t("confirm", { count: preview.audience })}
              </label>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={preview.audience === 0}
              >
                {t("send")}
              </button>
            </form>
          )}
        </>
      )}

      {list.length > 0 && (
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("subject")}</th>
              <th>{t("lang")}</th>
              <th>{t("status")}</th>
              <th>{t("when")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((campaign) => (
              <tr key={campaign.id}>
                <td>
                  <Link
                    href={`/admin/campaigns?id=${campaign.id}`}
                    className="table-title"
                  >
                    {campaign.subject}
                  </Link>
                </td>
                <td>{campaign.lang.toUpperCase()}</td>
                <td>
                  <span
                    className={`badge badge--${campaign.status === "sent" ? "active" : "pending"}`}
                  >
                    {t(`status_${campaign.status}`)}
                  </span>
                  {campaign.status === "sent" && (
                    <div className="muted small">
                      {t("recipients", { count: campaign.recipients })}
                    </div>
                  )}
                </td>
                <td className="muted small">
                  {when.format(
                    new Date(campaign.sent_at ?? campaign.created_at),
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
