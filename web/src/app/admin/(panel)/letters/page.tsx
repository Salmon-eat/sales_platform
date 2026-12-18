import { Send } from "lucide-react";

import Link from "@/components/SiteLink";
import { LOCALES } from "@/i18n/routing";
import { adminT } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

import { sendTestLetter } from "../../letters-actions";
import { type LetterTexts, LetterTextsForm } from "./LetterTextsForm";

type LetterKinds = { kinds: string[] };
type LetterPreview = { subject: string; html: string; text: string };

/** Every letter the site sends, in every language, on a desktop and a phone width, with a test copy. */
export default async function LettersPage({
  searchParams,
}: {
  searchParams: Promise<{
    kind?: string;
    lang?: string;
    sent?: string;
    error?: string;
    saved?: string;
    reset?: string;
  }>;
}) {
  const params = await searchParams;
  const t = await adminT("letters");
  const { kinds } = await adminFetch<LetterKinds>("/admin/letters");
  const kind = kinds.includes(params.kind ?? "") ? params.kind! : kinds[0];
  const lang = (LOCALES as readonly string[]).includes(params.lang ?? "")
    ? params.lang!
    : "es";
  const [letter, texts] = await Promise.all([
    adminFetch<LetterPreview>(`/admin/letters/${kind}?lang=${lang}`),
    // only event letters can be edited: for the others the API answers 404
    adminFetch<LetterTexts>(`/admin/letters/${kind}/texts?lang=${lang}`).catch(
      () => null,
    ),
  ]);
  const query = (next: { kind?: string; lang?: string }) =>
    `/admin/letters?${new URLSearchParams({ kind, lang, ...next })}`;

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
      </header>

      <nav className="admin-tabs">
        {kinds.map((key) => (
          <Link
            key={key}
            href={query({ kind: key })}
            className={
              key === kind ? "admin-tab admin-tab--active" : "admin-tab"
            }
          >
            {t(`kind_${key}` as "kind_code")}
          </Link>
        ))}
      </nav>
      <nav className="admin-tabs">
        {LOCALES.map((code) => (
          <Link
            key={code}
            href={query({ lang: code })}
            className={
              code === lang ? "admin-tab admin-tab--active" : "admin-tab"
            }
          >
            {code.toUpperCase()}
            {texts?.edited.includes(code) && (
              <span title={t("editedMark")}> •</span>
            )}
          </Link>
        ))}
      </nav>

      {params.sent && <p className="notice notice--ok">{t("sent")}</p>}
      {params.error && <p className="notice notice--error">{t("failed")}</p>}

      <form action={sendTestLetter} className="letter-bar">
        <p>
          <span className="muted">{t("subject")}:</span>{" "}
          <strong>{letter.subject}</strong>
        </p>
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="lang" value={lang} />
        <button type="submit" className="btn btn--primary">
          <Send size={14} aria-hidden /> {t("sendTest")}
        </button>
      </form>

      <div className="letter-previews">
        <figure>
          <figcaption className="muted">{t("desktop")}</figcaption>
          <iframe
            title={t("desktop")}
            srcDoc={letter.html}
            sandbox=""
            className="letter-frame"
          />
        </figure>
        <figure>
          <figcaption className="muted">{t("phone")}</figcaption>
          <iframe
            title={t("phone")}
            srcDoc={letter.html}
            sandbox=""
            className="letter-frame letter-frame--phone"
          />
        </figure>
      </div>

      {texts && (
        // its own state per letter and language: what was typed for one never goes to another
        <LetterTextsForm
          key={`${kind}:${lang}`}
          kind={kind}
          lang={lang}
          texts={texts}
          done={params.saved ? "saved" : params.reset ? "reset" : null}
        />
      )}

      <details className="panel">
        <summary>{t("text")}</summary>
        <pre className="letter-text">{letter.text}</pre>
      </details>
    </section>
  );
}
