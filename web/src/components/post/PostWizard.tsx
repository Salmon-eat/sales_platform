"use client";

import { Check, Loader2 } from "lucide-react";
import Link from "@/components/SiteLink";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { actOnAd, type AdInput, saveAd } from "@/app/[locale]/my-actions";
import { asLocale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import { offeredKinds } from "@/lib/sections";
import { sectionFieldsOf } from "@/lib/taxonomy";
import type { AttributeDef, CategoryNode, MyListingDetail, Taxonomy } from "@/lib/types";

import { AdPreview } from "./AdPreview";
import { AttributeField, FieldLabel } from "./AttributeField";
import { type Photo, PhotoManager } from "./PhotoManager";
import { PinPicker } from "./PinPicker";
import { TownPicker } from "./TownPicker";
import {
  DESCRIPTION_MAX,
  type Draft,
  type Gap,
  gaps,
  PRICE_KINDS,
  type PriceKind,
  SAVE_AFTER,
  type StepKey,
  stepsFor,
  TITLE_MAX,
} from "./wizard-rules";

type Props = {
  taxonomy: Taxonomy;
  /** the account's name and phone, so nobody types them again */
  defaults: { name: string; phone: string };
  maxPhotos: number;
  days: number;
  /** an ad being edited; absent when writing a new one */
  initial?: MyListingDetail | null;
};

const PERIODS = ["", "month", "week", "day", "hour"] as const;
/** statuses the author can send for checking; an active ad is simply saved */
const SUBMITTABLE = ["draft", "rejected", "expired", "paused"];

/** Leaf categories only: a heading with children is not a place for an ad. A retired kind is offered
 * only to the ad already in it. */
function leaves(nodes: CategoryNode[], current: number): { id: number; name: string; depth: number }[] {
  const out: { id: number; name: string; depth: number }[] = [];
  const walk = (list: CategoryNode[], depth: number) => {
    for (const node of offeredKinds(list, current)) {
      if (node.children?.length) {
        out.push({ id: -node.id, name: node.name, depth }); // a heading, not choosable
        walk(node.children, depth + 1);
      } else out.push({ id: node.id, name: node.name, depth });
    }
  };
  walk(nodes, 0);
  return out;
}

function findCategory(nodes: CategoryNode[], id: number): CategoryNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const inside = node.children?.length ? findCategory(node.children, id) : null;
    if (inside) return inside;
  }
  return null;
}

function draftOf(initial: MyListingDetail | null | undefined, sectionKey: string, defaults: Props["defaults"]): Draft {
  return {
    sectionKey,
    categoryId: initial?.category_id ?? 0,
    title: initial?.title ?? "",
    description: initial?.description ?? "",
    attributes: initial?.attributes ?? {},
    price: initial?.price != null ? String(initial.price) : "",
    pricePeriod: initial?.price_period ?? "",
    priceKind: PRICE_KINDS.includes(initial?.price_kind as PriceKind) ? (initial?.price_kind as PriceKind) : "fixed",
    town:
      initial?.location_id && initial.location_name
        ? { id: initial.location_id, name: initial.location_name, slug: initial.location_slug ?? "", level: "municipio" }
        : null,
    pin: initial?.pin ?? null,
    contactName: initial?.contact?.name ?? defaults.name,
    contactPhone: initial?.contact?.phone ?? defaults.phone,
    otherProfession: initial?.other_profession ?? "",
  };
}

/**
 * Posting an ad step by step: what it is, its characteristics, price and town, contact, photos, and a
 * last look at the ad as visitors will see it before it goes to the moderators. Each step checks what
 * it asked for, with the category's own required fields from the taxonomy; the API checks it all again.
 */
export function PostWizard({ taxonomy, defaults, maxPhotos, days, initial }: Props) {
  const t = useTranslations("post");
  const locale = asLocale(useLocale());
  const sections = useMemo(() => taxonomy.sections.filter((s) => s.kind === "listings"), [taxonomy]);
  const startSection =
    (initial ? sections.find((s) => findCategory(s.categories, initial.category_id))?.key : undefined) ??
    sections[0]?.key ??
    "";

  const [draft, setDraft] = useState<Draft>(() => draftOf(initial, startSection, defaults));
  const [saved, setSaved] = useState<MyListingDetail | null>(initial ?? null);
  const [dirty, setDirty] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>((initial?.photos ?? []).map((p) => ({ id: p.id, thumb: p.thumb })));
  const [stepIndex, setStepIndex] = useState(0);
  const [reached, setReached] = useState(initial ? Number.POSITIVE_INFINITY : 0);
  const [problems, setProblems] = useState<Gap[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"sent" | "saved" | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const section = sections.find((s) => s.key === draft.sectionKey);
  const savedCategory = saved?.category_id ?? 0;
  const options = useMemo(() => (section ? leaves(section.categories, savedCategory) : []), [section, savedCategory]);
  const category = section && draft.categoryId ? findCategory(section.categories, draft.categoryId) : null;
  // the category's own fields first: a car's make comes before the year and mileage every vehicle has
  const fields: AttributeDef[] = [...(category?.attributes ?? []), ...sectionFieldsOf(section?.attributes ?? [], category)];
  const required = category?.required ?? [];
  const steps = stepsFor(fields);
  const step: StepKey = steps[Math.min(stepIndex, steps.length - 1)];
  const invalid = (key: string) => problems.some((gap) => gap.key === key);

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setDirty(true);
    setProblems([]);
  }

  function setAttribute(key: string, value: unknown) {
    const next = { ...draft.attributes };
    if (value === "" || value === false || value === null || (Array.isArray(value) && !value.length)) delete next[key];
    else next[key] = value;
    update({ attributes: next });
  }

  function labelOf(key: string): string {
    if (key === "category" || key === "title" || key === "description" || key === "town" || key === "otherProfession")
      return t(key);
    return fields.find((field) => field.key === key)?.label ?? key;
  }

  function problemText(found: Gap[]): string {
    const short = found.filter((gap) => gap.min);
    const missing = found.filter((gap) => !gap.min).map((gap) => labelOf(gap.key));
    return [
      ...(missing.length ? [t("missing", { fields: missing.join(", ") })] : []),
      ...short.map((gap) => t("tooShort", { field: labelOf(gap.key), count: gap.min ?? 0 })),
    ].join(" ");
  }

  function show(index: number) {
    setStepIndex(index);
    setReached((value) => Math.max(value, index));
    setProblems([]);
    setError(null);
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function errorText(code: string): string {
    const key = `errors.${code}` as "errors.generic";
    return t.has(key) ? t(key) : t("errors.generic");
  }

  async function save(): Promise<MyListingDetail | null> {
    if (!draft.town?.id) return null;
    const input: AdInput = {
      category_id: draft.categoryId,
      location_id: draft.town.id,
      lang: locale,
      title: draft.title.trim(),
      description: draft.description.trim(),
      price: draft.priceKind === "free" || !draft.price ? null : Math.round(Number(draft.price)),
      price_period: draft.pricePeriod || null,
      price_kind: draft.priceKind,
      attributes: draft.attributes,
      contact: { name: draft.contactName.trim(), phone: draft.contactPhone.trim() },
      other_profession: category?.asks_name ? draft.otherProfession.trim() : null,
      pin: draft.pin,
    };
    const result = await saveAd(input, locale, saved?.id);
    if (!result.ok) {
      setError(errorText(result.error));
      return null;
    }
    setSaved(result.listing);
    setDirty(false);
    return result.listing;
  }

  async function next() {
    const found = gaps(step, draft, fields, required, { asksName: Boolean(category?.asks_name) });
    if (found.length) {
      setProblems(found);
      return;
    }
    const savePoint = steps.indexOf(SAVE_AFTER);
    if (stepIndex >= savePoint && (dirty || !saved)) {
      setBusy(true);
      const ok = await save();
      setBusy(false);
      if (!ok) return;
    }
    show(stepIndex + 1);
  }

  async function finish() {
    setBusy(true);
    setError(null);
    const current = dirty || !saved ? await save() : saved;
    if (current && SUBMITTABLE.includes(current.status)) {
      const result = await actOnAd(current.id, "submit", locale);
      if (result.ok) setDone("sent");
      else setError(errorText(result.error));
    } else if (current) setDone("saved");
    setBusy(false);
  }

  if (done) {
    return (
      <div className="post-done">
        <span className="post-done__icon" aria-hidden>
          <Check size={26} />
        </span>
        <h2>{done === "sent" ? t("sentTitle") : t("savedTitle")}</h2>
        <p className="muted">{done === "sent" ? t("sentText") : t("savedText")}</p>
        <Link href={`${localizedPath(locale, { type: "static", key: "account" })}?tab=ads`} className="btn btn--primary btn--lg">
          {t("toMyAds")}
        </Link>
      </div>
    );
  }

  const stepName = (key: StepKey) =>
    t(`step${key.charAt(0).toUpperCase()}${key.slice(1)}` as "stepWhat");

  return (
    <div className="ad-wizard" ref={top}>
      <nav className="ad-wizard__steps" aria-label={t("stepOf", { n: stepIndex + 1, total: steps.length })}>
        <ol>
          {steps.map((key, index) => (
            <li key={key}>
              <button
                type="button"
                className={index === stepIndex ? "ad-wizard__step ad-wizard__step--current" : "ad-wizard__step"}
                aria-current={index === stepIndex ? "step" : undefined}
                disabled={index > reached || busy}
                onClick={() => show(index)}
              >
                <span className="ad-wizard__num" aria-hidden>
                  {index < stepIndex ? <Check size={13} /> : index + 1}
                </span>
                <span className="ad-wizard__label">{stepName(key)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <form
        className="ad-wizard__panel"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (step === "check") finish();
          else next();
        }}
      >
        <h2 className="ad-wizard__title">
          <small className="muted">{t("stepOf", { n: stepIndex + 1, total: steps.length })}</small>
          {step === "check" ? t("previewTitle") : stepName(step)}
        </h2>
        {(step === "what" || step === "details" || step === "place") && (
          <p className="muted small">{t("requiredNote")}</p>
        )}

        {step === "what" && (
          <>
            <div className="field-row">
              <label className="field">
                <FieldLabel text={t("section")} required />
                <select
                  value={draft.sectionKey}
                  onChange={(e) => update({ sectionKey: e.target.value, categoryId: 0, attributes: {} })}
                >
                  {sections.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" data-field="category">
                <FieldLabel text={t("category")} required />
                <select
                  value={draft.categoryId || ""}
                  aria-required
                  aria-invalid={invalid("category") || undefined}
                  onChange={(e) => update({ categoryId: Number(e.target.value), attributes: {} })}
                >
                  <option value="" disabled>
                    {t("categoryPick")}
                  </option>
                  {options.map((option) =>
                    option.id < 0 ? (
                      <option key={option.id} value="" disabled>
                        {`— ${option.name}`}
                      </option>
                    ) : (
                      <option key={option.id} value={option.id}>
                        {" ".repeat(option.depth * 3)}
                        {option.name}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
            {category?.asks_name && (
              // the trade is not in the list yet: its name helps the team add it
              <label className="field" data-field="otherProfession">
                <FieldLabel text={t("otherProfession")} required />
                <input
                  value={draft.otherProfession}
                  maxLength={80}
                  aria-required
                  aria-invalid={invalid("otherProfession") || undefined}
                  placeholder={t("otherProfessionHint")}
                  onChange={(e) => update({ otherProfession: e.target.value })}
                />
              </label>
            )}
            <label className="field" data-field="title">
              <FieldLabel text={t("title")} required />
              <input
                value={draft.title}
                maxLength={TITLE_MAX}
                aria-required
                aria-invalid={invalid("title") || undefined}
                placeholder={t("titlePlaceholder")}
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            <label className="field" data-field="description">
              <FieldLabel text={t("description")} required />
              <textarea
                value={draft.description}
                maxLength={DESCRIPTION_MAX}
                rows={6}
                aria-required
                aria-invalid={invalid("description") || undefined}
                placeholder={t("descriptionPlaceholder")}
                onChange={(e) => update({ description: e.target.value })}
              />
              <small className="muted">{t("descriptionHint")}</small>
            </label>
          </>
        )}

        {step === "details" &&
          fields.map((field) => (
            <AttributeField
              key={field.key}
              field={field}
              value={draft.attributes[field.key]}
              required={required.includes(field.key)}
              invalid={invalid(field.key)}
              onChange={(value) => setAttribute(field.key, value)}
            />
          ))}

        {step === "place" && (
          <>
            <TownPicker value={draft.town} invalid={invalid("town")} onChange={(town) => update({ town, pin: town.id === draft.town?.id ? draft.pin : null })} />
            <PinPicker key={draft.town?.slug} town={draft.town} pin={draft.pin} onChange={(pin) => update({ pin })} />
            <div className="field">
              <span>{t("price")}</span>
              <div className="chips-row">
                {PRICE_KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={kind === draft.priceKind}
                    className={kind === draft.priceKind ? "chip chip--on" : "chip"}
                    onClick={() => update({ priceKind: kind })}
                  >
                    {t(`kind_${kind}`)}
                  </button>
                ))}
              </div>
              {draft.priceKind !== "free" && (
                <div className="price-row">
                  <input
                    inputMode="numeric"
                    aria-label={t("price")}
                    value={draft.price}
                    placeholder="€"
                    onChange={(e) => update({ price: e.target.value.replace(/\D/g, "").slice(0, 9) })}
                  />
                  <select
                    aria-label={t("price")}
                    value={draft.pricePeriod}
                    onChange={(e) => update({ pricePeriod: e.target.value })}
                  >
                    {PERIODS.map((period) => (
                      <option key={period || "once"} value={period}>
                        {t(`period_${period || "once"}`)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </>
        )}

        {step === "contact" && (
          <div className="field-row">
            <label className="field">
              <span>{t("yourName")}</span>
              <input
                value={draft.contactName}
                maxLength={200}
                autoComplete="name"
                onChange={(e) => update({ contactName: e.target.value })}
              />
            </label>
            <label className="field">
              <span>{t("phone")}</span>
              <input
                type="tel"
                autoComplete="tel"
                value={draft.contactPhone}
                placeholder="+34 600 000 000"
                onChange={(e) => update({ contactPhone: e.target.value })}
              />
            </label>
          </div>
        )}

        {step === "photos" && saved && (
          <PhotoManager
            listingId={saved.id}
            photos={photos}
            onChange={setPhotos}
            max={maxPhotos}
            onError={(code) => setError(errorText(code))}
          />
        )}

        {step === "check" && (
          <>
            <AdPreview
              draft={draft}
              where={[section?.name, category?.name].filter(Boolean).join(" · ")}
              fields={fields}
              photos={photos}
              onChange={(key) => show(steps.indexOf(key))}
            />
            {saved && SUBMITTABLE.includes(saved.status) && <p className="muted small">{t("sendHint", { days })}</p>}
          </>
        )}

        {problems.length > 0 && (
          <p className="form-error" role="alert">
            {problemText(problems)}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="ad-wizard__nav">
          {stepIndex > 0 && (
            <button type="button" className="btn btn--outline btn--lg" disabled={busy} onClick={() => show(stepIndex - 1)}>
              {t("back")}
            </button>
          )}
          <button type="submit" className="btn btn--primary btn--lg" disabled={busy}>
            {busy && <Loader2 size={16} className="spin" aria-hidden />}
            {step !== "check" ? t("next") : saved && !SUBMITTABLE.includes(saved.status) ? t("saveChanges") : t("send")}
          </button>
        </div>
      </form>
    </div>
  );
}
