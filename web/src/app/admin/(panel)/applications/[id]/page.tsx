import Link from "@/components/SiteLink";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { ApiError } from "@/lib/api";
import { adminFetch, getCurrentUser } from "@/lib/auth";
import type { AdminApplicationDetail } from "@/lib/types";

import { erasePerson, replyInChat, setApplicationStatus } from "../../../actions";
import { ConfirmButton } from "../../links/ConfirmButton";
import { StatusSelect } from "../StatusSelect";
import { listingKindKey, STATUSES } from "../statuses";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erased?: string }> };

export default async function ApplicationPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  let a: AdminApplicationDetail;
  try {
    a = await adminFetch<AdminApplicationDetail>(`/admin/applications/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const t = await adminT("applications");
  const tc = await adminT("common");
  const tl = await adminT("listings");
  const dateTime = new Intl.DateTimeFormat(await getAdminLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
  const fmt = (iso: string) => dateTime.format(new Date(iso));
  const statuses = Object.entries(STATUSES).map(([value, key]) => [value, t(`status.${key}`)] as const);
  const utm = Object.entries(a.utm);
  const { erased } = await searchParams;
  const isAdmin = (await getCurrentUser())?.role === "admin";

  return (
    <>
      <nav className="breadcrumbs">
        <Link href="/admin/applications">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>#{a.id}</span>
      </nav>
      <div className="admin-head">
        <h1>{a.name}</h1>
        <StatusSelect key={a.status} id={a.id} value={a.status} options={statuses} label={t("table.status")} action={setApplicationStatus} />
      </div>

      {erased && <p className="notice notice--ok">{t("gdpr.erased", { count: Number(erased) || 1 })}</p>}
      {a.anonymized_at && !erased && <p className="notice">{t("gdpr.anonymizedAt", { date: fmt(a.anonymized_at) })}</p>}

      <div className="app-detail">
        <section className="admin-card">
          <h2>{t("detail.request")}</h2>
          {a.listing ? (
            <>
              <span className="badge">{t(`kind.${listingKindKey(a.kind)}`)}</span>
              <Link href={`/admin/listings/${a.listing.id}`} className="app-detail__job">
                {a.listing.title}
              </Link>
              <div className="inline-form">
                <span className={`status status--${a.listing.status}`}>{tl(`status.${a.listing.status}`)}</span>
                <span className="muted">
                  №{a.listing.id} · {a.listing.location_name ?? t("row.noCity")}
                </span>
              </div>
            </>
          ) : (
            <>
              <span className={a.source === "chat" ? "badge badge--chat" : "badge badge--muted"}>{t(a.source === "chat" ? "kind.message" : "kind.callback")}</span>
              <dl className="app-detail__dl">
                <dt>{t("table.sector")}</dt>
                <dd>{a.category_name ?? t("row.anyCategory")}</dd>
                <dt>{t("table.city")}</dt>
                <dd>{a.location_name ?? t("row.noCity")}</dd>
              </dl>
            </>
          )}
          {a.comment && (
            <>
              <h3>{t("table.comment")}</h3>
              <p className="app-detail__comment">{a.comment}</p>
            </>
          )}
          {a.answers.length > 0 && (
            <>
              <h3>{t("detail.answers")}</h3>
              <dl className="app-detail__dl app-detail__answers">
                {a.answers.map((x) => (
                  <Fragment key={x.question}>
                    <dt>{x.question}</dt>
                    <dd>{x.answer}</dd>
                  </Fragment>
                ))}
              </dl>
            </>
          )}
          {a.request && (
            <>
              <dl className="app-detail__dl">
                {a.request.proposed_at && (
                  <>
                    <dt>{t("detail.proposedAt")}</dt>
                    <dd>{fmt(a.request.proposed_at)}</dd>
                  </>
                )}
                {a.request.description && (
                  <>
                    <dt>{t("detail.work")}</dt>
                    <dd>{a.request.description}</dd>
                  </>
                )}
                {a.request.location && (
                  <>
                    <dt>{t("detail.where")}</dt>
                    <dd>{a.request.location}</dd>
                  </>
                )}
              </dl>
              {a.request.photos.length > 0 && (
                <p className="app-detail__photos">
                  {a.request.photos.map((photo) => {
                    const src = `/admin/api/applications/${a.id}/request/photos/${photo.id}`;
                    return (
                      <a key={photo.id} href={src} target="_blank" rel="noopener">
                        <img src={src} alt="" width={96} height={Math.round((96 * photo.height) / photo.width)} />
                      </a>
                    );
                  })}
                </p>
              )}
            </>
          )}
          {a.files.length > 0 && (
            <>
              <h3>{t("detail.cv")}</h3>
              {a.files.map((f) => (
                <p key={f.id} className="app-detail__file">
                  <a href={`/admin/api/applications/${a.id}/files/${f.id}`} className="btn btn--ghost-dark btn--sm" download>
                    {t("detail.cvDownload")}
                  </a>{" "}
                  <span className="muted small">
                    {f.filename} · {Math.max(1, Math.round(f.size / 1024))} KB
                  </span>
                </p>
              ))}
            </>
          )}
        </section>

        <section className="admin-card">
          <h2>{t("detail.contact")}</h2>
          <dl className="app-detail__dl">
            <dt>{t("detail.phone")}</dt>
            <dd>{a.phone ? <a href={`tel:${a.phone}`}>{a.phone}</a> : <span className="muted">{t("row.noPhone")}</span>}</dd>
            <dt>{t("table.contact")}</dt>
            <dd>{a.source === "chat" && !a.phone ? t("kind.message") : t(`messenger.${a.messenger}`)}</dd>
            <dt>{t("table.inSpain")}</dt>
            <dd>{a.in_spain === null ? "—" : a.in_spain ? tc("yes") : tc("no")}</dd>
            <dt>{t("detail.siteLang")}</dt>
            <dd>{a.lang.toUpperCase()}</dd>
            <dt>{t("table.date")}</dt>
            <dd>{fmt(a.created_at)}</dd>
            <dt>{t("gdpr.consent")}</dt>
            <dd>{t("gdpr.consentValue", { date: fmt(a.consent_at), version: a.consent_version })}</dd>
            {utm.length > 0 && (
              <>
                <dt>{t("detail.utm")}</dt>
                <dd className="small">
                  {utm.map(([k, v]) => (
                    <div key={k}>
                      {k}: {v}
                    </div>
                  ))}
                </dd>
              </>
            )}
          </dl>
        </section>
      </div>

      {a.source === "chat" && (
        <section className="admin-section">
          <h2>{t("chat.title")}</h2>
          <p className="muted small">{t("chat.hint")}</p>
          <ol className="chat-thread">
            {a.messages.map((m) => (
              <li key={m.id} className={`chat-msg chat-msg--${m.author}`}>
                <span className="chat-msg__who">
                  {m.author === "visitor" ? a.name : (m.author_name ?? t("chat.manager"))} · {fmt(m.created_at)}
                </span>
                {m.text && <p>{m.text}</p>}
              </li>
            ))}
          </ol>
          {!a.anonymized_at && (
            <form action={replyInChat} className="chat-reply">
              <input type="hidden" name="id" value={a.id} />
              <textarea name="text" required maxLength={1000} rows={3} placeholder={t("chat.placeholder")} />
              <button type="submit" className="btn btn--primary">
                {t("chat.send")}
              </button>
            </form>
          )}
        </section>
      )}

      {a.notes.length > 0 && (
        <section className="admin-section">
          <h2>{t("detail.notes")}</h2>
          <ul className="app-detail__list">
            {a.notes.map((n) => (
              <li key={n.id}>
                <span className="muted small">{fmt(n.created_at)}</span> {n.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="admin-section">
        <h2>{t("detail.history")}</h2>
        {a.history.length === 0 ? (
          <p className="muted">{t("detail.noHistory")}</p>
        ) : (
          <ul className="app-detail__list">
            {a.history.map((h) => (
              <li key={h.id}>
                <Link href={`/admin/applications/${h.id}`}>#{h.id}</Link>{" "}
                <span className="muted small">{fmt(h.created_at)}</span> ·{" "}
                {h.listing ? h.listing.title : (h.category_name ?? t("kind.callback"))} ·{" "}
                {t(`status.${STATUSES[h.status]}`)}
              </li>
            ))}
          </ul>
        )}
      </section>
      {isAdmin && !a.anonymized_at && (
        <section className="admin-section gdpr-box">
          <h2>{t("gdpr.title")}</h2>
          <p className="muted small">{t("gdpr.hint", { count: a.person_applications })}</p>
          <div className="inline-form">
            <a href={`/admin/api/applications/${a.id}/person-data`} className="btn btn--ghost-dark btn--sm" download>
              {t("gdpr.export")}
            </a>
            <form action={erasePerson}>
              <input type="hidden" name="id" value={a.id} />
              <ConfirmButton question={t("gdpr.confirm", { count: a.person_applications })} className="btn btn--danger btn--sm">
                {t("gdpr.erase")}
              </ConfirmButton>
            </form>
          </div>
        </section>
      )}
    </>
  );
}