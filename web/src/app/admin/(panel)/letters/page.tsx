import { Send } from "lucide-react";

import Link from "@/components/SiteLink";
import { LOCALES } from "@/i18n/routing";
import { adminT } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

import { LETTER_FIELDS, readProblem } from "@/lib/letter-editor";

import {
  resetLetterTexts,
  saveLetterTexts,
  sendTestLetter,
} from "../../letters-actions";

type LetterKinds = { kinds: string[] };
type LetterPreview = { subject: string; html: string; text: string };
/** Only event letters have texts the team can change; for the others the API answers 404. */
type LetterTexts = {
  placeholders: string[];
  fields: Record<string, { default: string; value: string | null }>;
  edited: string[];
};
// the fields long enough to need several lines
const LONG_FIELDS = new Set(["intro", "note"]);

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
    problems?: string;
  }>;
}) {
  const params = await searchParams;
  const t = await adminT("letters");
  const { kinds } = await adminFetch<LetterKinds>("/admin/letters");
  const kind = kinds.includes(params.kind ?? "") ? params.kind! : kinds[0];
  const lang = (LOCALES as readonly string[]).includes(params.lang ?? "")
    ? params.lang!
    : "es";
  const letter = await adminFetch<LetterPreview>(
    `/admin/letters/${kind}?lang=${lang}`,
  );
  const texts = await adminFetch<LetterTexts>(
    `/admin/letters/${kind}/texts?lang=${lang}`,
  ).catch(() => null);
  const problems = (params.problems ?? "")
    .split("\n")
    .map(readProblem)
    .filter((problem) => problem !== null);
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
      {params.saved && <p className="notice notice--ok">{t("textsSaved")}</p>}
      {params.reset && <p className="notice notice--ok">{t("textsReset")}</p>}
      {problems.length > 0 && (
        <div className="notice notice--error">
          <p>{t("textsRefused")}</p>
          <ul>
            {problems.map((problem, index) => (
              <li key={index}>
                {t(`field_${problem.field}` as "field_subject")}:{" "}
                {problem.type === "unknown"
                  ? t("problemUnknown", { name: `{${problem.name}}` })
                  : t(
                      problem.type === "braces"
                        ? "problemBraces"
                        : "problemLong",
                    )}
              </li>
            ))}
          </ul>
        </div>
      )}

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
        <form action={saveLetterTexts} className="post-form letter-editor">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="lang" value={lang} />
          <h2 className="admin-subhead">
            {t("editTitle", { lang: lang.toUpperCase() })}
          </h2>
          <p className="muted small">
            {t("editHint")}{" "}
            {texts.placeholders.map((name) => (
              <code
                key={name}
                className="letter-placeholder"
              >{`{${name}}`}</code>
            ))}
          </p>
          {LETTER_FIELDS.map((field) => {
            const { default: ours, value } = texts.fields[field];
            const label = t(`field_${field}`);
            return (
              <label key={field} className="field">
                <span>{label}</span>
                {LONG_FIELDS.has(field) ? (
                  <textarea
                    name={field}
                    rows={3}
                    maxLength={2000}
                    defaultValue={value ?? ""}
                    placeholder={ours}
                  />
                ) : (
                  <input
                    name={field}
                    maxLength={field === "button" ? 100 : 300}
                    defaultValue={value ?? ""}
                    placeholder={ours}
                  />
                )}
              </label>
            );
          })}
          <div className="admin-row-actions">
            <button type="submit" className="btn btn--primary">
              {t("saveTexts")}
            </button>
            {texts.edited.includes(lang) && (
              <button
                type="submit"
                formAction={resetLetterTexts}
                className="link-button"
              >
                {t("resetTexts")}
              </button>
            )}
          </div>
        </form>
      )}

      <details className="panel">
        <summary>{t("text")}</summary>
        <pre className="letter-text">{letter.text}</pre>
      </details>
    </section>
  );
}
