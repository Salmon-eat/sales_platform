import { Check, Globe, RefreshCw, X } from "lucide-react";
import { Fragment } from "react";

import { adminT } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

import { collectWords, decideWord, decideWords } from "../../search-words-actions";
import { AdminPager } from "../AdminPager";
import { SelectAll } from "./SelectAll";

type Proposal = {
  id: number;
  word: string;
  lang: string;
  searches: number;
  opened: number;
  status: string;
  category_id: number | null;
  category: string | null;
  section: string | null;
  /** "search": learned from visitors; "offline": a batch of slang written ahead */
  source: "search" | "offline";
  batch: string | null;
};

const PAGE = 100;
const SOURCES = ["search", "offline"] as const;
/** the form the row boxes belong to: the rows hold forms of their own, and forms cannot nest */
const BATCH_FORM = "batch-decide";

/** The same thing in four languages, as Wikidata knows it. */
type Lookup = {
  id: string;
  title: string;
  description: string;
  url: string;
  words: Record<string, string[]>;
};

/**
 * Suggested search synonyms awaiting review.
 *
 * A nightly job looks at searches with no results and at the ad opened next. When many separate
 * visits point at the same category, the word is added automatically; the rest is reviewed here,
 * because a wrong synonym applies to every ad in the category.
 */
export default async function SearchWordsPage({
  searchParams,
}: {
  searchParams: Promise<{
    ok?: string;
    error?: string;
    status?: string;
    lookup?: string;
    source?: string;
    page?: string;
    decided?: string;
  }>;
}) {
  const { ok, error, status, lookup, source: sourceParam, page: pageParam, decided } = await searchParams;
  const t = await adminT("searchWords");
  const shown = status === "added" || status === "ignored" ? status : "new";
  const source = SOURCES.find((s) => s === sourceParam) ?? null;
  const page = Math.max(1, Math.floor(Number(pageParam)) || 1);
  const href = (changes: Record<string, string | number | null>) => {
    const params: Record<string, string | number | null> = { status: shown, source, ...changes };
    const qs = new URLSearchParams(
      Object.entries(params).flatMap(([k, v]) => (v === null || v === "" || (k === "page" && v === 1) ? [] : [[k, String(v)]])),
    );
    return `/admin/search-words?${qs}`;
  };
  const query = new URLSearchParams({ status: shown, limit: String(PAGE), offset: String((page - 1) * PAGE) });
  if (source) query.set("source", source);
  const { items: proposals, total } = await adminFetch<{ items: Proposal[]; total: number }>(
    `/admin/search-words/proposals?${query}`,
  );
  const deciding = shown === "new" && proposals.length > 0;
  // what Wikidata says this word is, fetched only for the row somebody asked about
  const asked = Number(lookup) || 0;
  const found = asked
    ? await adminFetch<{ found: Lookup | null }>(`/admin/search-words/lookup?proposal_id=${asked}`)
        .then((r) => r.found)
        .catch(() => null)
    : null;

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        <form action={collectWords}>
          <button type="submit" className="btn btn--outline">
            <RefreshCw size={14} aria-hidden /> {t("collect")}
          </button>
        </form>
      </header>

      {ok && <p className="notice notice--ok">{t("done")}</p>}
      {decided && <p className="notice notice--ok">{t("decided", { count: Number(decided) || 0 })}</p>}
      {error && <p className="notice notice--error">{t("failed")}</p>}

      <nav className="admin-tabs">
        {(["new", "added", "ignored"] as const).map((key) => (
          <a
            key={key}
            href={href({ status: key, page: null })}
            className={shown === key ? "admin-tab admin-tab--active" : "admin-tab"}
          >
            {t(`tab_${key}`)}
          </a>
        ))}
      </nav>
      <nav className="admin-tabs">
        {([null, ...SOURCES] as const).map((key) => (
          <a
            key={key ?? "all"}
            href={href({ source: key, page: null })}
            className={source === key ? "admin-tab admin-tab--active" : "admin-tab"}
          >
            {t(`source_${key ?? "all"}`)}
          </a>
        ))}
      </nav>

      {deciding && (
        <form id={BATCH_FORM} action={decideWords} className="admin-presets">
          <input type="hidden" name="source" value={source ?? ""} />
          <button type="submit" name="action" value="add" className="btn btn--primary btn--small">
            <Check size={13} aria-hidden /> {t("addChosen")}
          </button>
          <button type="submit" name="action" value="ignore" className="btn btn--outline btn--small">
            <X size={13} aria-hidden /> {t("ignoreChosen")}
          </button>
        </form>
      )}

      {proposals.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              {deciding && (
                <th>
                  <SelectAll form={BATCH_FORM} label={t("selectAll")} />
                </th>
              )}
              <th>{t("word")}</th>
              <th>{t("category")}</th>
              <th>{t("evidence")}</th>
              {shown === "new" && <th />}
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <Fragment key={p.id}>
              <tr>
                {deciding && (
                  <td>
                    <input type="checkbox" name="ids" value={p.id} form={BATCH_FORM} aria-label={p.word} />
                  </td>
                )}
                <td>
                  <strong>{p.word}</strong> <span className="muted small">{p.lang}</span>
                </td>
                <td>
                  {p.category ? (
                    <>
                      {p.category}
                      {p.section && <span className="muted small"> · {p.section}</span>}
                    </>
                  ) : (
                    <span className="muted">{t("noGuess")}</span>
                  )}
                </td>
                <td className="muted small">
                  {p.source === "offline"
                    ? t("offline", { batch: p.batch ?? "" })
                    : t("counts", { searches: p.searches, opened: p.opened })}
                </td>
                {shown === "new" && (
                  <td className="admin-table__actions">
                    <a
                      href={href({ page, lookup: p.id })}
                      className="btn btn--outline btn--small"
                    >
                      <Globe size={13} aria-hidden /> {t("lookUp")}
                    </a>
                    {p.category_id && (
                      <form action={decideWord}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="action" value="add" />
                        <button type="submit" className="btn btn--primary btn--small">
                          <Check size={13} aria-hidden /> {t("add")}
                        </button>
                      </form>
                    )}
                    <form action={decideWord}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="action" value="ignore" />
                      <button type="submit" className="btn btn--outline btn--small">
                        <X size={13} aria-hidden /> {t("ignore")}
                      </button>
                    </form>
                  </td>
                )}
              </tr>
              {asked === p.id && (
                <tr className="lookup-row">
                  <td colSpan={shown === "new" ? 5 : 3}>
                    {found === null ? (
                      <p className="muted">{t("lookupNothing", { word: p.word })}</p>
                    ) : (
                      <div className="lookup">
                        <p>
                          <strong>{found.title}</strong>{" "}
                          <span className="muted small">{found.description}</span>{" "}
                          <a href={found.url} target="_blank" rel="noreferrer noopener" className="muted small">
                            {found.id}
                          </a>
                        </p>
                        <dl className="lookup__words">
                          {Object.entries(found.words).map(([code, names]) => (
                            <div key={code}>
                              <dt>{code}</dt>
                              <dd>{names.join(", ")}</dd>
                            </div>
                          ))}
                        </dl>
                        {p.category_id && (
                          <form action={decideWord}>
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="action" value="add" />
                            <input type="hidden" name="words" value={JSON.stringify(found.words)} />
                            <button type="submit" className="btn btn--primary btn--small">
                              <Check size={13} aria-hidden /> {t("addAll", { category: p.category ?? "" })}
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}

      <AdminPager page={page} pages={Math.ceil(total / PAGE)} link={(n) => href({ page: n })} />

      <p className="muted small">{t("note")}</p>
    </section>
  );
}
