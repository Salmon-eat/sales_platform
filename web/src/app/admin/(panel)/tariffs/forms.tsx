import { Save } from "lucide-react";

import { LOCALES } from "@/i18n/routing";
import { adminT } from "@/lib/admin-locale";
import { adminFetch } from "@/lib/auth";
import {
  type AdminCommission,
  type AdminPlan,
  type AdminProduct,
  type AdminPromoCode,
  type AdminStartOffer,
  PLAN_ACTIONS,
  PLAN_LINES,
  PLAN_PERIODS,
  PRODUCT_EFFECTS,
  PRODUCT_KINDS,
  PRODUCT_UNITS,
  type Texts,
  textIn,
} from "@/lib/admin-tariffs";
import { basisToPercent, centsToEuros } from "@/lib/tariffs";

import {
  saveCommission,
  savePlan,
  saveProduct,
  savePromoCode,
  saveStartOffer,
} from "../../tariffs-actions";

type T = Awaited<ReturnType<typeof adminT<"tariffs">>>;

/** One text per site language, Spanish first and required (it is the fallback on the site). */
function LangInputs({
  t,
  prefix,
  values,
}: {
  t: T;
  prefix: string;
  values?: Texts;
}) {
  return (
    <fieldset className="tariff-langs">
      <legend>{t(`field.${prefix}` as "field.name")}</legend>
      {LOCALES.map((lang) => (
        <label key={lang} className="field">
          <span>{lang.toUpperCase()}</span>
          <input
            name={`${prefix}_${lang}`}
            defaultValue={values?.[lang] ?? ""}
            required={lang === "es"}
            maxLength={120}
          />
        </label>
      ))}
    </fieldset>
  );
}

/** Features typed one per line in each language; line N in every language is the same feature. */
function FeatureInputs({ t, values }: { t: T; values?: Texts[] }) {
  return (
    <fieldset className="tariff-langs">
      <legend>{t("field.features")}</legend>
      <p className="muted small tariff-langs__hint">{t("featuresHint")}</p>
      {LOCALES.map((lang) => (
        <label key={lang} className="field">
          <span>{lang.toUpperCase()}</span>
          <textarea
            name={`features_${lang}`}
            rows={3}
            defaultValue={(values ?? [])
              .map((feature) => feature[lang] ?? "")
              .join("\n")}
          />
        </label>
      ))}
    </fieldset>
  );
}

function Check({
  name,
  label,
  checked,
}: {
  name: string;
  label: string;
  checked: boolean;
}) {
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={checked} /> {label}
    </label>
  );
}

function Submit({ t }: { t: T }) {
  return (
    <div>
      <button type="submit" className="btn btn--primary">
        <Save size={14} aria-hidden /> {t("save")}
      </button>
    </div>
  );
}

export async function PlanForm({ plan }: { plan?: AdminPlan }) {
  const t = await adminT("tariffs");
  return (
    <form action={savePlan} className="panel tariff-form">
      <h2 className="tariff-form__title">
        {plan ? t("editPlan", { key: plan.key }) : t("newPlan")}
      </h2>
      <input type="hidden" name="id" value={plan?.id ?? ""} />
      <div className="field-row">
        {!plan && (
          <label className="field">
            <span>{t("field.key")}</span>
            <input
              name="key"
              required
              pattern="[a-z0-9_]{2,40}"
              placeholder="professional"
            />
          </label>
        )}
        <label className="field">
          <span>{t("field.line")}</span>
          <select name="line" defaultValue={plan?.line ?? "citobazar"}>
            {PLAN_LINES.map((line) => (
              <option key={line} value={line}>
                {t(`line_${line}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("field.price")}</span>
          <input
            name="price"
            inputMode="decimal"
            defaultValue={centsToEuros(plan?.price ?? null)}
            placeholder={t("priceHint")}
          />
        </label>
        <label className="field">
          <span>{t("field.period")}</span>
          <select name="period" defaultValue={plan?.period ?? ""}>
            <option value="">—</option>
            {PLAN_PERIODS.map((period) => (
              <option key={period} value={period}>
                {t(`period_${period}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("field.max_ads")}</span>
          <input
            name="max_ads"
            type="number"
            min={1}
            defaultValue={plan?.max_ads ?? ""}
          />
        </label>
        <label className="field">
          <span>{t("field.action")}</span>
          <select name="action" defaultValue={plan?.action ?? "choose"}>
            {PLAN_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {t(`action_${action}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("field.sort")}</span>
          <input
            name="sort"
            type="number"
            min={0}
            defaultValue={plan?.sort ?? 0}
          />
        </label>
      </div>
      <LangInputs t={t} prefix="name" values={plan?.name} />
      <FeatureInputs t={t} values={plan?.features} />
      <div className="checks">
        <Check
          name="highlighted"
          label={t("highlighted")}
          checked={plan?.highlighted ?? false}
        />
        <Check
          name="active"
          label={t("active")}
          checked={plan?.active ?? true}
        />
      </div>
      <Submit t={t} />
    </form>
  );
}

export async function ProductForm({ product }: { product?: AdminProduct }) {
  const t = await adminT("tariffs");
  return (
    <form action={saveProduct} className="panel tariff-form">
      <h2 className="tariff-form__title">
        {product ? t("editProduct", { key: product.key }) : t("newProduct")}
      </h2>
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <div className="field-row">
        {!product && (
          <>
            <label className="field">
              <span>{t("field.key")}</span>
              <input
                name="key"
                required
                pattern="[a-z0-9_]{2,40}"
                placeholder="highlight_7"
              />
            </label>
            <label className="field">
              <span>{t("field.kind")}</span>
              <select name="kind" defaultValue="promotion">
                {PRODUCT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind_${kind}`)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          <span>{t("field.price")}</span>
          <input
            name="price"
            inputMode="decimal"
            defaultValue={centsToEuros(product?.price ?? null)}
          />
        </label>
        <label className="field">
          <span>{t("field.price_to")}</span>
          <input
            name="price_to"
            inputMode="decimal"
            defaultValue={centsToEuros(product?.price_to ?? null)}
          />
        </label>
        <label className="field">
          <span>{t("field.unit")}</span>
          <select name="unit" defaultValue={product?.unit ?? ""}>
            <option value="">—</option>
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`unit_${unit}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("field.days")}</span>
          <input
            name="days"
            type="number"
            min={0}
            max={365}
            defaultValue={product?.days ?? 0}
          />
        </label>
        <label className="field">
          <span>{t("field.effect")}</span>
          <select name="effect" defaultValue={product?.effect ?? ""}>
            <option value="">—</option>
            {PRODUCT_EFFECTS.map((effect) => (
              <option key={effect} value={effect}>
                {t(`effect_${effect}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("field.sort")}</span>
          <input
            name="sort"
            type="number"
            min={0}
            defaultValue={product?.sort ?? 0}
          />
        </label>
      </div>
      <p className="muted small">{t("productHint")}</p>
      <LangInputs t={t} prefix="name" values={product?.name} />
      <div className="checks">
        <Check
          name="active"
          label={t("active")}
          checked={product?.active ?? true}
        />
      </div>
      <Submit t={t} />
    </form>
  );
}

export async function StartOfferForm({ offer }: { offer?: AdminStartOffer }) {
  const t = await adminT("tariffs");
  return (
    <form action={saveStartOffer} className="panel tariff-form">
      <h2 className="tariff-form__title">
        {offer ? t("editOffer", { name: offer.name }) : t("newOffer")}
      </h2>
      <input type="hidden" name="id" value={offer?.id ?? ""} />
      <div className="field-row">
        <label className="field">
          <span>{t("field.offerName")}</span>
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={offer?.name ?? ""}
          />
        </label>
        <label className="field">
          <span>{t("field.starts_on")}</span>
          <input
            name="starts_on"
            type="date"
            required
            defaultValue={offer?.starts_on ?? ""}
          />
        </label>
        <label className="field">
          <span>{t("field.ends_on")}</span>
          <input
            name="ends_on"
            type="date"
            defaultValue={offer?.ends_on ?? ""}
          />
        </label>
      </div>
      <div className="checks">
        <Check
          name="base_free"
          label={t("baseFree")}
          checked={offer?.base_free ?? true}
        />
        <Check
          name="paid_promotion"
          label={t("paidPromotion")}
          checked={offer?.paid_promotion ?? true}
        />
        <Check
          name="active"
          label={t("active")}
          checked={offer?.active ?? true}
        />
      </div>
      <Submit t={t} />
    </form>
  );
}

export async function PromoCodeForm({
  code,
  promotions,
  locale,
}: {
  code?: AdminPromoCode;
  promotions: AdminProduct[];
  locale: string;
}) {
  const t = await adminT("tariffs");
  return (
    <form action={savePromoCode} className="panel tariff-form">
      <h2 className="tariff-form__title">
        {code ? t("editCode", { code: code.code }) : t("newCode")}
      </h2>
      <input type="hidden" name="id" value={code?.id ?? ""} />
      <div className="field-row">
        {code ? (
          // the code and its discount are already given out: only the limits change
          <p className="muted">{t("codeFixed")}</p>
        ) : (
          <>
            <label className="field">
              <span>{t("field.code")}</span>
              <input
                name="code"
                required
                pattern="[A-Za-z0-9\-]{3,30}"
                placeholder="START-10"
              />
            </label>
            <label className="field">
              <span>{t("field.percent")}</span>
              <input name="percent" type="number" min={1} max={100} />
            </label>
            <label className="field">
              <span>{t("field.amount")}</span>
              <input name="amount" inputMode="decimal" />
            </label>
          </>
        )}
        <label className="field">
          <span>{t("field.starts_on")}</span>
          <input
            name="starts_on"
            type="date"
            defaultValue={code?.starts_on ?? ""}
          />
        </label>
        <label className="field">
          <span>{t("field.ends_on")}</span>
          <input
            name="ends_on"
            type="date"
            defaultValue={code?.ends_on ?? ""}
          />
        </label>
        <label className="field">
          <span>{t("field.max_uses")}</span>
          <input
            name="max_uses"
            type="number"
            min={1}
            defaultValue={code?.max_uses ?? ""}
          />
        </label>
      </div>
      <fieldset className="tariff-langs">
        <legend>{t("field.products")}</legend>
        <p className="muted small tariff-langs__hint">{t("productsHint")}</p>
        <div className="checks">
          {promotions.map((product) => (
            <Check
              key={product.key}
              name="products"
              label={textIn(product.name, locale)}
              checked={code?.products.includes(product.key) ?? false}
            />
          ))}
        </div>
      </fieldset>
      <div className="checks">
        <Check
          name="active"
          label={t("active")}
          checked={code?.active ?? true}
        />
      </div>
      <Submit t={t} />
    </form>
  );
}

/** A commission is a fixed row: its rates and whether it is charged at all (all off at launch). */
export async function CommissionRow({ row }: { row: AdminCommission }) {
  const t = await adminT("tariffs");
  return (
    <tr>
      <td>{t(`commission_${row.key}` as "commission_parts_sale")}</td>
      <td colSpan={4}>
        <form action={saveCommission} className="tariff-inline">
          <input type="hidden" name="id" value={row.key} />
          <label>
            <span>{t("field.percent_min")}</span>
            <input
              name="percent_min"
              inputMode="decimal"
              defaultValue={basisToPercent(row.percent_min)}
            />
          </label>
          <label>
            <span>{t("field.percent_max")}</span>
            <input
              name="percent_max"
              inputMode="decimal"
              defaultValue={basisToPercent(row.percent_max)}
            />
          </label>
          <label>
            <span>{t("field.fixed_from")}</span>
            <input
              name="fixed_from"
              inputMode="decimal"
              defaultValue={centsToEuros(row.fixed_from)}
            />
          </label>
          <Check name="enabled" label={t("enabled")} checked={row.enabled} />
          <button type="submit" className="btn btn--outline btn--sm">
            <Save size={14} aria-hidden /> {t("save")}
          </button>
        </form>
      </td>
    </tr>
  );
}

type PriceChange = {
  id: number;
  field: "price" | "price_to" | "period" | "days" | "max_ads";
  old_value: string | null;
  new_value: string | null;
  changed_at: string;
};

/** Who changed a price and when, newest first; stays hidden if the API has no history to give. */
export async function PriceHistory({
  entity,
  id,
  locale,
}: {
  entity: "plan" | "product";
  id: number;
  locale: string;
}) {
  const t = await adminT("tariffs");
  const rows = await adminFetch<PriceChange[]>(
    `/admin/price-changes?entity=${entity}&entity_id=${id}`,
  ).catch(() => null);
  if (rows === null) return null;
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
  // prices are kept as cents in text; other fields (days, a period word) read as they are
  const value = (field: PriceChange["field"], raw: string | null) => {
    if (raw === null || raw === "") return "—";
    if ((field === "price" || field === "price_to") && /^\d+$/.test(raw))
      return `${centsToEuros(Number(raw))} €`;
    if (field === "period" && t.has(`period_${raw}` as "period_month"))
      return t(`period_${raw}` as "period_month");
    return raw;
  };
  return (
    <section className="tariff-history">
      <h3>{t("history")}</h3>
      {rows.length === 0 ? (
        <p className="muted small">{t("historyEmpty")}</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <span className="muted small">
                {when.format(new Date(row.changed_at))}
              </span>{" "}
              {t(`field.${row.field}`)}: {value(row.field, row.old_value)} →{" "}
              <strong>{value(row.field, row.new_value)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
