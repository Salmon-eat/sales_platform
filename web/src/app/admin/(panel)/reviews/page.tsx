import Link from "@/components/SiteLink";
import { Star } from "lucide-react";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";

import { setReviewHidden } from "../../reviews-actions";
import { AdminPager } from "../AdminPager";

type Review = {
  id: number;
  rating: number;
  text: string;
  reply: string | null;
  author_name: string;
  seller_name: string;
  seller_id: number;
  listing_id: number | null;
  created_at: string;
  is_hidden: boolean;
  withdrawn: boolean;
};

type ReviewPage = {
  items: Review[];
  total: number;
  page: number;
  per_page: number;
};

/** Reviews of sellers. The team hides an abusive or fake one; it is kept and can be put back. */
export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{
    hidden?: string;
    page?: string;
    ok?: string;
    error?: string;
  }>;
}) {
  const params = await searchParams;
  const hidden = params.hidden === "1";
  const asked = Number(params.page);
  const page = Number.isSafeInteger(asked) && asked > 0 ? asked : 1;
  const t = await adminT("reviews");
  const locale = await getAdminLocale();
  const data = await adminFetch<ReviewPage>(
    `/admin/reviews?hidden=${hidden}&page=${page}`,
  );
  const pages = Math.ceil(data.total / data.per_page);
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeZone: "Europe/Madrid",
  });
  const link = (to: number) =>
    `/admin/reviews?${hidden ? "hidden=1&" : ""}page=${to}`;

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
          href="/admin/reviews"
          className={hidden ? "admin-tab" : "admin-tab admin-tab--active"}
          aria-current={hidden ? undefined : "page"}
        >
          {t("tabShown")}
        </Link>
        <Link
          href="/admin/reviews?hidden=1"
          className={hidden ? "admin-tab admin-tab--active" : "admin-tab"}
          aria-current={hidden ? "page" : undefined}
        >
          {t("tabHidden")}
        </Link>
      </nav>

      {params.ok && <p className="notice notice--ok">{t("done")}</p>}
      {params.error && <p className="notice notice--error">{t("failed")}</p>}

      {data.items.length === 0 ? (
        <p className="muted">{t("empty")}</p>
      ) : (
        <ul className="mod-list">
          {data.items.map((review) => (
            <li key={review.id} className="mod-card">
              <div className="mod-card__text">
                <div className="mod-card__top">
                  <span className="badge">
                    <Star size={12} aria-hidden /> {review.rating}/5
                  </span>
                  <span className="muted small">
                    #{review.id} · {when.format(new Date(review.created_at))}
                  </span>
                </div>
                <p className="mod-card__body">{review.text || "—"}</p>
                {review.reply && (
                  <p className="mod-card__flags">
                    {t("reply")}: {review.reply}
                  </p>
                )}
                <dl className="mod-card__meta">
                  <div>
                    <dt>{t("seller")}</dt>
                    <dd>
                      {review.seller_name} · #{review.seller_id}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("author")}</dt>
                    <dd>{review.author_name}</dd>
                  </div>
                </dl>
              </div>
              <div className="mod-card__side">
                {review.withdrawn ? (
                  <p className="muted small">{t("withdrawn")}</p>
                ) : (
                  <form action={setReviewHidden}>
                    <input type="hidden" name="id" value={review.id} />
                    <input
                      type="hidden"
                      name="hide"
                      value={review.is_hidden ? "0" : "1"}
                    />
                    <button
                      type="submit"
                      className={
                        review.is_hidden
                          ? "btn btn--outline btn--block"
                          : "btn btn--primary btn--block"
                      }
                    >
                      {review.is_hidden ? t("show") : t("hide")}
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AdminPager page={page} pages={pages} link={link} />
    </section>
  );
}
