"use client";

import { ArrowUp, Sparkles, Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { buy } from "@/app/[locale]/order-actions";
import { asLocale } from "@/i18n/routing";
import { formatMoney } from "@/lib/tariffs";
import type { Product } from "@/lib/types";

// the icon follows what the extra does; the names and prices come from the admin
const ICONS = { bump: ArrowUp, highlight: Sparkles } as const;

function iconOf(key: string) {
  if (key.startsWith("highlight")) return ICONS.highlight;
  return key === "bump" ? ICONS.bump : Star;
}

/** "Raise it", "colour it", "put it on top": ordering an extra for one of my ads. */
export function PromoteButtons({
  listingId,
  products,
}: {
  listingId: number;
  products: Product[];
}) {
  const t = useTranslations("promote");
  const locale = asLocale(useLocale());
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");

  async function order(product: string) {
    setBusy(true);
    setError(null);
    const result = await buy(product, listingId, code);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.checkout) {
      window.location.href = result.checkout;
      return;
    }
    // no card account yet (the order waits for the team to confirm a transfer), or a code made it free
    setDone(product);
    router.refresh();
  }

  if (done) return <p className="promote__done muted small">{t("ordered")}</p>;

  const forAds = products.filter((product) => product.target === "listing");
  if (forAds.length === 0) return null;

  return (
    <div className="promote">
      {forAds.map((product) => {
        const Icon = iconOf(product.key);
        return (
          <button
            key={product.key}
            type="button"
            className="btn btn--outline btn--sm"
            disabled={busy}
            onClick={() => order(product.key)}
          >
            <Icon size={14} aria-hidden /> {product.name} ·{" "}
            {formatMoney(product.amount, locale)}
          </button>
        );
      })}
      <input
        className="promote__code"
        aria-label={t("code")}
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        placeholder={`${t("code")} (${t("codeHint")})`}
        maxLength={30}
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
      />
      {error && (
        <span className="form-error">
          {t.has(`errors.${error}` as "errors.generic")
            ? t(`errors.${error}` as "errors.generic")
            : t("errors.generic")}
        </span>
      )}
    </div>
  );
}
