import Link from "@/components/SiteLink";

import { LOCALES } from "@/i18n/routing";
import { adminT } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

import { restoreContent, saveContent } from "../../../content-actions";
import { ContentForm } from "./ContentForm";

type ContentText = { lang: string; title: string; body: string; data: Record<string, unknown>; edited_at: string | null };

/** One page text, one language at a time: title, text, and the structured part as JSON. */
export default async function ContentEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ lang?: string; ok?: string; error?: string }>;
}) {
  const { key: raw } = await params;
  const key = decodeURIComponent(raw);
  const { lang: asked, ok, error } = await searchParams;
  const t = await adminT("content");
  const texts = await adminFetch<ContentText[]>(`/admin/content/${encodeURIComponent(key)}`);
  const lang = LOCALES.includes(asked as (typeof LOCALES)[number]) ? (asked as string) : "es";
  const text = texts.find((item) => item.lang === lang);
  // a language the seed lacks starts from the Spanish text, so nothing has to be retyped
  const start = text ?? texts.find((item) => item.lang === "es") ?? texts[0];

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <p className="muted">
            <Link href="/admin/content">{t("title")}</Link>
          </p>
          <h1>{key}</h1>
        </div>
      </header>

      <nav className="choice-pills" aria-label={t("lang")}>
        {LOCALES.map((code) => (
          <Link
            key={code}
            href={`/admin/content/${encodeURIComponent(key)}?lang=${code}`}
            className={code === lang ? "pill pill--active" : "pill"}
          >
            {code.toUpperCase()}
            {texts.some((item) => item.lang === code) ? "" : " +"}
          </Link>
        ))}
      </nav>

      {ok && <p className="notice notice--ok">{t(ok === "original" ? "originalDone" : "saved")}</p>}
      {error && <p className="notice notice--error">{t(error === "shape" ? "badShape" : "failed")}</p>}
      {!text && <p className="muted">{t("newLang")}</p>}

      {/* a new form per language: what was typed in one tab never rides into another */}
      <ContentForm key={lang} action={saveContent} badJson={t("badJson")}>
        <input type="hidden" name="key" value={key} />
        <input type="hidden" name="lang" value={lang} />
        <label className="field">
          <span>{t("titleField")}</span>
          <input name="title" required maxLength={200} defaultValue={start?.title ?? ""} />
        </label>
        <label className="field">
          <span>{t("body")}</span>
          <textarea name="body" rows={14} maxLength={50000} defaultValue={start?.body ?? ""} />
        </label>
        <label className="field">
          <span>{t("data")}</span>
          <textarea name="data" rows={10} spellCheck={false} defaultValue={JSON.stringify(start?.data ?? {}, null, 2)} />
          <small className="muted">{t("dataHint")}</small>
        </label>
        <button type="submit" className="btn btn--primary">
          {t("save")}
        </button>
      </ContentForm>

      {text?.edited_at && (
        <form action={restoreContent} className="panel">
          <input type="hidden" name="key" value={key} />
          <input type="hidden" name="lang" value={lang} />
          <p className="muted">{t("originalHint")}</p>
          <button type="submit" className="btn btn--outline">
            {t("original")}
          </button>
        </form>
      )}
    </section>
  );
}
