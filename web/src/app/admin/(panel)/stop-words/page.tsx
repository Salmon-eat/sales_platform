import { Plus, X } from "lucide-react";

import { adminT } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

import { addStopWord, removeStopWord } from "../../stop-words-actions";

type StopWord = { id: number; group: string; word: string; created_at: string };
// the API sends every group, empty ones included; their names are the moderation queue's flag names
type StopWords = { groups: string[]; words: StopWord[] };

/** Words that put an ad in front of a moderator with a warning. They never reject an ad by themselves. */
export default async function StopWordsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const t = await adminT("stopWords");
  const tm = await adminT("moderation");
  const { groups, words } = await adminFetch<StopWords>("/admin/stop-words");
  const groupName = (group: string) => tm(`flag_stop_${group}` as "flag_stop_money");

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        <span className="admin-count">{t("total", { count: words.length })}</span>
      </header>

      {ok && <p className="notice notice--ok">{t("done")}</p>}
      {error && <p className="notice notice--error">{error === "exists" ? t("exists") : t("failed")}</p>}

      <form action={addStopWord} className="panel field-row">
        <label className="field">
          <span>{t("group")}</span>
          <select name="group" required defaultValue="">
            <option value="" disabled>
              {t("pickGroup")}
            </option>
            {groups.map((group) => (
              <option key={group} value={group}>
                {groupName(group)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("word")}</span>
          <input name="word" required minLength={2} maxLength={80} placeholder={t("wordHint")} />
        </label>
        <div>
          <button type="submit" className="btn btn--primary">
            <Plus size={14} aria-hidden /> {t("add")}
          </button>
        </div>
      </form>

      {groups.map((group) => {
        const inGroup = words.filter((word) => word.group === group);
        return (
          <div key={group}>
            <h2 className="admin-subhead">{groupName(group)}</h2>
            {inGroup.length === 0 ? (
              <p className="muted">{t("empty")}</p>
            ) : (
              <ul className="stop-words">
                {inGroup.map((word) => (
                  <li key={word.id} className="stop-word">
                    {word.word}
                    <form action={removeStopWord}>
                      <input type="hidden" name="id" value={word.id} />
                      <button type="submit" className="admin-link-button" aria-label={t("remove", { word: word.word })}>
                        <X size={12} aria-hidden />
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
