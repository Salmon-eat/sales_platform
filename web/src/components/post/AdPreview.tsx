"use client";

import { Camera, MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { formatEuro } from "@/lib/listing-format";
import type { AttributeDef } from "@/lib/types";

import type { Photo } from "./PhotoManager";
import type { Draft, StepKey } from "./wizard-rules";

type Props = {
  draft: Draft;
  where: string;
  fields: AttributeDef[];
  photos: Photo[];
  onChange: (step: StepKey) => void;
};

/** A characteristic as the listing page says it: the option's name, the number with its unit, or a tick. */
function shown(field: AttributeDef, value: unknown, locale: string): string | null {
  if (value === undefined || value === null || value === "" || value === false) return null;
  if (value === true) return "✓";
  const label = (v: unknown) => field.options.find((o) => o.value === v)?.label ?? String(v);
  if (Array.isArray(value)) return value.length ? value.map(label).join(", ") : null;
  if (typeof value === "number") {
    // a year stays 2015; kilometres are grouped (120 000) like on the listing page
    const number = field.unit ? new Intl.NumberFormat(locale).format(value) : String(value);
    return field.unit ? `${number} ${field.unit}` : number;
  }
  return label(value);
}

/** The ad as visitors will see it, before it is sent; every part links back to the step that sets it. */
export function AdPreview({ draft, where, fields, photos, onChange }: Props) {
  const t = useTranslations("post");
  const locale = useLocale();
  const price =
    draft.priceKind === "free"
      ? t("kind_free")
      : draft.price
        ? `${formatEuro(Number(draft.price), locale)}${draft.pricePeriod ? ` ${t(`period_${draft.pricePeriod}` as "period_month")}` : ""}`
        : t("noPrice");
  const facts = fields
    .map((field) => ({ field, text: shown(field, draft.attributes[field.key], locale) }))
    .filter((fact): fact is { field: AttributeDef; text: string } => fact.text !== null);

  const change = (step: StepKey) => (
    <button type="button" className="link-button ad-preview__change" onClick={() => onChange(step)}>
      {t("change")}
    </button>
  );

  return (
    <article className="ad-preview" aria-label={t("previewTitle")}>
      <div className="ad-preview__photo">
        {photos[0] ? (
          <img src={photos[0].thumb} alt="" />
        ) : (
          <span className="ad-preview__nophoto">
            <Camera size={22} aria-hidden />
            {t("noPhotos")}
          </span>
        )}
        {change("photos")}
      </div>
      <div className="ad-preview__body">
        <p className="muted small">
          {where}
          {change("what")}
        </p>
        <h3 className="ad-preview__title">{draft.title}</h3>
        <p className="ad-preview__price">
          <strong>{price}</strong>
          {draft.priceKind === "negotiable" && <span className="chip">{t("kind_negotiable")}</span>}
          {change("place")}
        </p>
        <p className="ad-preview__town muted">
          <MapPin size={14} aria-hidden /> {draft.town?.name}
        </p>
        {facts.length > 0 && (
          <dl className="ad-preview__facts">
            {facts.map(({ field, text }) => (
              <div key={field.key}>
                <dt>{field.label}</dt>
                <dd>{text}</dd>
              </div>
            ))}
            {change("details")}
          </dl>
        )}
        <p className="ad-preview__text">{draft.description}</p>
        {(draft.contactName || draft.contactPhone) && (
          <p className="muted small">
            {[draft.contactName, draft.contactPhone].filter(Boolean).join(" · ")}
            {change("contact")}
          </p>
        )}
      </div>
    </article>
  );
}
