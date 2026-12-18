"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import {
  LETTER_FIELDS,
  readProblem,
  type LetterTextsState,
} from "@/lib/letter-editor";

import { resetLetterTexts, saveLetterTexts } from "../../letters-actions";

export type LetterTexts = {
  placeholders: string[];
  fields: Record<string, { default: string; value: string | null }>;
  edited: string[];
};

// the fields long enough to need several lines
const LONG_FIELDS = new Set(["intro", "note"]);

type Props = {
  kind: string;
  lang: string;
  texts: LetterTexts;
  /** the last step that went through (from the page address); hidden once a newer try is refused */
  done: "saved" | "reset" | null;
};

/** The team's wording of one letter in one language. A refused text keeps what was typed. */
export function LetterTextsForm({ kind, lang, texts, done }: Props) {
  const t = useTranslations("admin.letters");
  const [state, action, pending] = useActionState<LetterTextsState, FormData>(
    saveLetterTexts,
    {},
  );
  const problems = (state.problems ?? [])
    .map(readProblem)
    .filter((problem) => problem !== null);

  return (
    // a new key per refusal: the fields come back with what was typed, not with the saved texts
    <form
      key={state.attempt ?? 0}
      action={action}
      className="post-form letter-editor"
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="lang" value={lang} />
      <h2 className="admin-subhead">
        {t("editTitle", { lang: lang.toUpperCase() })}
      </h2>
      <p className="muted small">
        {t("editHint")}{" "}
        {texts.placeholders.map((name) => (
          <code key={name} className="letter-placeholder">{`{${name}}`}</code>
        ))}
      </p>
      {done && state.attempt === undefined && (
        <p className="notice notice--ok">
          {t(done === "saved" ? "textsSaved" : "textsReset")}
        </p>
      )}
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
      {state.failed && <p className="notice notice--error">{t("failed")}</p>}
      {LETTER_FIELDS.map((field) => {
        const { default: ours, value } = texts.fields[field];
        const shown = state.values ? state.values[field] : (value ?? "");
        return (
          <label key={field} className="field">
            <span>{t(`field_${field}`)}</span>
            {LONG_FIELDS.has(field) ? (
              <textarea
                name={field}
                rows={3}
                maxLength={2000}
                defaultValue={shown}
                placeholder={ours}
              />
            ) : (
              <input
                name={field}
                maxLength={field === "button" ? 100 : 300}
                defaultValue={shown}
                placeholder={ours}
              />
            )}
          </label>
        );
      })}
      <div className="admin-row-actions">
        <button type="submit" className="btn btn--primary" disabled={pending}>
          {t("saveTexts")}
        </button>
        {texts.edited.includes(lang) && (
          <button
            type="submit"
            formAction={resetLetterTexts}
            formNoValidate
            className="link-button"
          >
            {t("resetTexts")}
          </button>
        )}
      </div>
    </form>
  );
}
