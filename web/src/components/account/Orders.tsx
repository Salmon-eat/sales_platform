import { getTranslations } from "next-intl/server";

import { getPrices, myOrders } from "@/app/[locale]/order-actions";
import type { Locale } from "@/i18n/routing";

/** What I bought and whether it has been paid; receipts are kept after the ad is gone. */
export async function Orders({ locale }: { locale: Locale }) {
  const t = await getTranslations("promote");
  const [orders, prices] = await Promise.all([myOrders(), getPrices(locale)]);
  if (orders.length === 0) return null;
  // the name from today's price list; an extra no longer sold keeps its old label (or its key)
  const names = new Map(prices.products.map((product) => [product.key, product.name]));
  const nameOf = (key: string) =>
    names.get(key) ?? (t.has(key as "bump") ? t(key as "bump") : key);

  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Madrid" });

  return (
    <section className="orders">
      <div className="home-block__head">
        <h2>{t("ordersTitle")}</h2>
      </div>
      <ul className="order-list">
        {orders.map((order) => (
          <li key={order.id} className="order-row">
            <span>{nameOf(order.product)}</span>
            <span className="muted small">
              {order.listing_id ? `#${order.listing_id}` : ""} · {date.format(new Date(order.created_at))}
            </span>
            <strong>{money.format(order.amount / 100)}</strong>
            <span className={`badge badge--${order.status === "paid" ? "active" : "pending"}`}>
              {t(`status_${order.status}` as "status_new")}
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">{t("howToPay")}</p>
    </section>
  );
}
