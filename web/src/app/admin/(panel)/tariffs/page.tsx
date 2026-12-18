import { Pencil, Plus, Rocket } from "lucide-react";
import Link from "@/components/SiteLink";

import { adminT, getAdminLocale } from "@/lib/admin-locale";
import { canOpen } from "@/lib/admin-roles";
import {
  type AdminCommission,
  type AdminPlan,
  type AdminProduct,
  type AdminPromoCode,
  type AdminStartOffer,
  currentOffer,
  PLAN_LINES,
  textIn,
} from "@/lib/admin-tariffs";
import { adminFetch, getCurrentUser } from "@/lib/auth";
import { centsToEuros, formatMoney, offerMonths } from "@/lib/tariffs";

import {
  CommissionRow,
  PlanForm,
  PriceHistory,
  ProductForm,
  PromoCodeForm,
  StartOfferForm,
} from "./forms";

const TABS = ["plans", "products", "offers", "codes", "commissions"] as const;
type Tab = (typeof TABS)[number];

type Search = {
  tab?: string;
  line?: string;
  edit?: string;
  new?: string;
  ok?: string;
  error?: string;
  field?: string;
};

function href(params: Record<string, string | undefined>) {
  const qs = new URLSearchParams(
    Object.entries(params).filter((pair): pair is [string, string] =>
      Boolean(pair[1]),
    ),
  );
  return `/admin/tariffs?${qs}`;
}

/** Prices, free periods, promo codes and commissions (owner's design, 2026-12-18). Staff read; admins edit. */
export default async function TariffsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const search = await searchParams;
  const tab: Tab = TABS.find((name) => name === search.tab) ?? "plans";
  const [t, locale, user] = await Promise.all([
    adminT("tariffs"),
    getAdminLocale(),
    getCurrentUser(),
  ]);
  const canEdit = Boolean(user && canOpen(user.role, "admin"));
  const editing = canEdit && (search.new === "1" || Boolean(search.edit));
  const money = (cents: number | null) =>
    cents === null ? t("individual") : formatMoney(cents, locale);
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Europe/Madrid",
  });
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
          new Date(`${value}T12:00:00Z`),
        )
      : "—";

  const errorText = () => {
    if (search.error === "field")
      return t("badField", {
        field: t.has(`field.${search.field}` as "field.key")
          ? t(`field.${search.field}` as "field.key")
          : (search.field ?? ""),
      });
    return t.has(`errors.${search.error}` as "errors.failed")
      ? t(`errors.${search.error}` as "errors.failed")
      : t("errors.failed");
  };

  return (
    <section className="admin-section">
      <header className="admin-head">
        <div>
          <h1>{t("title")}</h1>
          <p className="muted">{t("subtitle")}</p>
        </div>
        {canEdit && tab !== "commissions" && (
          <Link href={href({ tab, new: "1" })} className="btn btn--primary">
            <Plus size={16} aria-hidden /> {t(`create_${tab}`)}
          </Link>
        )}
      </header>

      <nav className="admin-tabs">
        {TABS.map((name) => (
          <Link
            key={name}
            href={href({ tab: name })}
            className={
              name === tab ? "admin-tab admin-tab--active" : "admin-tab"
            }
            aria-current={name === tab ? "page" : undefined}
          >
            {t(`tab_${name}`)}
          </Link>
        ))}
      </nav>

      {search.ok && <p className="notice notice--ok">{t("done")}</p>}
      {search.error && <p className="notice notice--error">{errorText()}</p>}
      {!canEdit && <p className="muted small">{t("readOnly")}</p>}

      {tab === "plans" && <PlansTab />}
      {tab === "products" && <ProductsTab />}
      {tab === "offers" && <OffersTab />}
      {tab === "codes" && <CodesTab />}
      {tab === "commissions" && <CommissionsTab />}
    </section>
  );

  function Status({ active }: { active: boolean }) {
    return (
      <span className={`badge badge--${active ? "active" : "pending"}`}>
        {active ? t("active") : t("inactive")}
      </span>
    );
  }

  function EditLink({ id }: { id: number | string }) {
    if (!canEdit) return null;
    return (
      <Link
        href={href({ tab, edit: String(id) })}
        className="btn btn--outline btn--sm"
        aria-label={t("edit")}
        title={t("edit")}
      >
        <Pencil size={14} aria-hidden />
      </Link>
    );
  }

  async function PlansTab() {
    const [plans, offers] = await Promise.all([
      adminFetch<AdminPlan[]>("/admin/plans"),
      adminFetch<AdminStartOffer[]>("/admin/start-offers"),
    ]);
    const line = PLAN_LINES.find((name) => name === search.line);
    const shown = line ? plans.filter((plan) => plan.line === line) : plans;
    const offer = currentOffer(offers, today);
    const months = offer ? offerMonths(offer) : null;
    const edited = plans.find((plan) => String(plan.id) === search.edit);
    return (
      <>
        {offer && (
          <section className="tariff-offer-card">
            <Rocket size={30} aria-hidden />
            <div className="tariff-offer-card__body">
              <span className="badge">{t("offerActive")}</span>
              <strong>{offer.name}</strong>
              <dl>
                <div>
                  <dt>{t("duration")}</dt>
                  <dd>
                    {months
                      ? t("months", { count: months })
                      : t("untilFurther")}
                  </dd>
                </div>
                <div>
                  <dt>{t("basePublications")}</dt>
                  <dd>
                    {offer.base_free ? formatMoney(0, locale) : t("paid")}
                  </dd>
                </div>
                <div>
                  <dt>{t("paidPromotion")}</dt>
                  <dd>{offer.paid_promotion ? t("on") : t("off")}</dd>
                </div>
              </dl>
            </div>
            {canEdit && (
              <Link
                href={href({ tab: "offers", edit: String(offer.id) })}
                className="btn btn--outline"
              >
                <Pencil size={14} aria-hidden /> {t("editPeriod")}
              </Link>
            )}
          </section>
        )}

        {editing &&
          (search.new === "1" ? (
            <PlanForm />
          ) : (
            edited && (
              <>
                <PlanForm plan={edited} />
                <PriceHistory entity="plan" id={edited.id} locale={locale} />
              </>
            )
          ))}

        <nav className="tariff-filter" aria-label={t("field.line")}>
          {[undefined, ...PLAN_LINES].map((name) => (
            <Link
              key={name ?? "all"}
              href={href({ tab, line: name })}
              className={
                name === line
                  ? "tariff-filter__item tariff-filter__item--active"
                  : "tariff-filter__item"
              }
            >
              {name ? t(`line_${name}`) : t("allLines")}
            </Link>
          ))}
        </nav>

        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("col.plan")}</th>
              <th>{t("col.price")}</th>
              <th>{t("col.period")}</th>
              <th>{t("col.limit")}</th>
              <th>{t("col.status")}</th>
              <th>{t("col.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((plan) => (
              <tr key={plan.id}>
                <td>
                  <strong>{textIn(plan.name, locale)}</strong>
                  <div className="muted small">
                    {t(`line_${plan.line}`)} · {plan.key}
                  </div>
                </td>
                <td>{money(plan.price)}</td>
                <td>{plan.period ? t(`period_${plan.period}`) : "—"}</td>
                <td>{plan.max_ads ?? "—"}</td>
                <td>
                  <Status active={plan.active} />
                </td>
                <td>
                  <EditLink id={plan.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }

  async function ProductsTab() {
    const products = await adminFetch<AdminProduct[]>("/admin/products");
    const edited = products.find(
      (product) => String(product.id) === search.edit,
    );
    const price = (product: AdminProduct) => {
      if (product.price === null) return t("onRequest");
      const from = money(product.price);
      if (product.price_to !== null)
        return `${from} – ${money(product.price_to)}`;
      return product.kind === "service" ? t("from", { amount: from }) : from;
    };
    return (
      <>
        {editing &&
          (search.new === "1" ? (
            <ProductForm />
          ) : (
            edited && (
              <>
                <ProductForm product={edited} />
                <PriceHistory entity="product" id={edited.id} locale={locale} />
              </>
            )
          ))}
        {(["promotion", "service"] as const).map((kind) => (
          <div key={kind}>
            <h2 className="admin-subhead">{t(`kinds_${kind}`)}</h2>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t("col.name")}</th>
                  <th>{t("col.price")}</th>
                  <th>
                    {kind === "promotion" ? t("col.days") : t("col.unit")}
                  </th>
                  <th>{t("col.status")}</th>
                  <th>{t("col.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {products
                  .filter((product) => product.kind === kind)
                  .map((product) => (
                    <tr key={product.id}>
                      <td>
                        <strong>{textIn(product.name, locale)}</strong>
                        <div className="muted small">
                          {product.key}
                          {product.effect &&
                            ` · ${t(`effect_${product.effect}`)}`}
                        </div>
                      </td>
                      <td>{price(product)}</td>
                      <td>
                        {kind === "promotion"
                          ? product.days || "—"
                          : product.unit
                            ? t(`unit_${product.unit}`)
                            : "—"}
                      </td>
                      <td>
                        <Status active={product.active} />
                      </td>
                      <td>
                        <EditLink id={product.id} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ))}
      </>
    );
  }

  async function OffersTab() {
    const offers = await adminFetch<AdminStartOffer[]>("/admin/start-offers");
    const running = currentOffer(offers, today);
    const edited = offers.find((offer) => String(offer.id) === search.edit);
    return (
      <>
        <p className="muted">{t("offersHint")}</p>
        {editing &&
          (search.new === "1" ? (
            <StartOfferForm />
          ) : (
            edited && <StartOfferForm offer={edited} />
          ))}
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("col.name")}</th>
              <th>{t("col.dates")}</th>
              <th>{t("basePublications")}</th>
              <th>{t("paidPromotion")}</th>
              <th>{t("col.status")}</th>
              <th>{t("col.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {offers.map((offer) => (
              <tr key={offer.id}>
                <td>
                  <strong>{offer.name}</strong>
                  {offer.id === running?.id && (
                    <div className="muted small">{t("runningNow")}</div>
                  )}
                </td>
                <td>
                  {date(offer.starts_on)} –{" "}
                  {offer.ends_on ? date(offer.ends_on) : t("untilFurther")}
                </td>
                <td>{offer.base_free ? formatMoney(0, locale) : t("paid")}</td>
                <td>{offer.paid_promotion ? t("on") : t("off")}</td>
                <td>
                  <Status active={offer.active} />
                </td>
                <td>
                  <EditLink id={offer.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }

  async function CodesTab() {
    const [codes, products] = await Promise.all([
      adminFetch<AdminPromoCode[]>("/admin/promo-codes"),
      adminFetch<AdminProduct[]>("/admin/products"),
    ]);
    const promotions = products.filter(
      (product) => product.kind === "promotion",
    );
    const names = new Map(
      promotions.map((product) => [product.key, textIn(product.name, locale)]),
    );
    const edited = codes.find((code) => String(code.id) === search.edit);
    return (
      <>
        <p className="muted">{t("codesHint")}</p>
        {editing &&
          (search.new === "1" ? (
            <PromoCodeForm promotions={promotions} locale={locale} />
          ) : (
            edited && (
              <PromoCodeForm
                code={edited}
                promotions={promotions}
                locale={locale}
              />
            )
          ))}
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("col.code")}</th>
              <th>{t("col.discount")}</th>
              <th>{t("col.products")}</th>
              <th>{t("col.dates")}</th>
              <th>{t("col.uses")}</th>
              <th>{t("col.status")}</th>
              <th>{t("col.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {codes.map((code) => (
              <tr key={code.id}>
                <td>
                  <strong>{code.code}</strong>
                </td>
                <td>
                  {code.percent !== null
                    ? `−${code.percent} %`
                    : `−${money(code.amount)}`}
                </td>
                <td className="small">
                  {code.products.length
                    ? code.products
                        .map((key) => names.get(key) ?? key)
                        .join(", ")
                    : t("allPromotions")}
                </td>
                <td className="small">
                  {date(code.starts_on)} –{" "}
                  {code.ends_on ? date(code.ends_on) : t("untilFurther")}
                </td>
                <td>
                  {code.uses}
                  {code.max_uses !== null && ` / ${code.max_uses}`}
                </td>
                <td>
                  <Status active={code.active} />
                </td>
                <td>
                  <EditLink id={code.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }

  async function CommissionsTab() {
    const rows = await adminFetch<AdminCommission[]>("/admin/commissions");
    return (
      <>
        <p className="notice">{t("commissionsHint")}</p>
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t("col.operation")}</th>
              <th colSpan={4}>{t("col.rates")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) =>
              canEdit ? (
                <CommissionRow key={row.key} row={row} />
              ) : (
                <tr key={row.key}>
                  <td>
                    {t(`commission_${row.key}` as "commission_parts_sale")}
                  </td>
                  <td colSpan={4}>
                    {[
                      row.percent_min !== null || row.percent_max !== null
                        ? `${(row.percent_min ?? 0) / 100}–${(row.percent_max ?? row.percent_min ?? 0) / 100} %`
                        : null,
                      row.fixed_from !== null
                        ? t("from", {
                            amount: `${centsToEuros(row.fixed_from)} €`,
                          })
                        : null,
                      row.enabled ? t("enabled") : t("off"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </>
    );
  }
}
