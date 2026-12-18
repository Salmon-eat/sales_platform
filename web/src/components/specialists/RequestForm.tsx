"use client";

import { CheckCircle2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Honeypot, honeypotValue, useHumanCheck } from "@/components/antibot";
import { PhoneInput } from "@/components/PhoneInput";
import { SearchSelect } from "@/components/SearchSelect";
import Link from "@/components/SiteLink";
import { asLocale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import { answersOf } from "@/lib/specialists";
import type { RequestDirection, RequestField } from "@/lib/types";

const MESSENGERS = [
  ["phone", "messengerPhone"],
  ["whatsapp", "messengerWhatsapp"],
  ["viber", "messengerViber"],
] as const;

// a text field this long gets a box of several lines (pay and conditions)
const LONG_TEXT = 300;

type Props = {
  direction: RequestDirection;
  provinces: { id: number; name: string }[];
  /** the first field's value the block's extra button opened the form with (a viewing) */
  need?: string;
  /** the list the person came from: shown after sending, and always at hand */
  back: string;
};

/**
 * A direction's request to the Citobazar team (the client's spec, 2026-12-18): who and how to reach them,
 * the direction's own fields as the API describes them, a comment and the consent. The answer is the
 * request's number.
 */
export function RequestForm({ direction, provinces, need, back }: Props) {
  const t = useTranslations("specialists");
  const tf = useTranslations("publishForm");
  const tApply = useTranslations("apply");
  const locale = asLocale(useLocale());
  const human = useHumanCheck(locale);
  const [messenger, setMessenger] = useState<(typeof MESSENGERS)[number][0]>("phone");
  const [status, setStatus] = useState<"idle" | "sending">("idle");
  const [sent, setSent] = useState<number | null>(null);
  const [error, setError] = useState<"phone" | "captcha" | "generic" | null>(null);
  const key = direction.key;

  // the first field of a direction is its kind of request: its words are the direction's own
  const label = (field: RequestField) =>
    field.key === "need" ? t(`directions.${key}.need` as "directions.realty.need") : t(`fields.${field.key}` as "fields.budget");
  const optionLabel = (field: RequestField, value: string) =>
    field.key === "need"
      ? t(`directions.${key}.needs.${value}` as "directions.realty.needs.buy")
      : t(`options.${field.key}.${value}` as "options.mode.online");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/v1/service-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction: key,
          company: direction.company === "none" ? null : value("company") || null,
          contact_name: value("contact_name"),
          phone: value("phone"),
          email: value("email") || null,
          messenger,
          province_id: value("province_id") ? Number(value("province_id")) : null,
          answers: answersOf(direction.fields, (name) => String(form.get(`a.${name}`) ?? "")),
          text: value("text"),
          lang: locale,
          consent: form.get("consent") === "on",
          website: honeypotValue(form),
          captcha: human.token(),
        }),
      });
      human.reset();
      if (res.ok) {
        const { id } = (await res.json()) as { id: number };
        setSent(id);
        return;
      }
      const body = await res.json().catch(() => null);
      if (body?.detail === "captcha") setError("captcha");
      else setError(body?.detail?.some?.((d: { loc?: string[] }) => d.loc?.includes("phone")) ? "phone" : "generic");
    } catch {
      setError("generic");
    }
    setStatus("idle");
  }

  if (sent !== null) {
    return (
      <div className="apply-card apply-success" role="status">
        <CheckCircle2 size={40} aria-hidden />
        <h3>{t("sentTitle", { number: sent })}</h3>
        <p>{t("sentText")}</p>
        <Link href={back} className="btn btn--outline">
          {t("back")}
        </Link>
      </div>
    );
  }

  const optional = <small className="muted">({tf("optional")})</small>;

  function input(field: RequestField) {
    const name = `a.${field.key}`;
    if (field.type === "choice") {
      const first = field.key === "need" && need && field.options.includes(need) ? need : "";
      return (
        <select name={name} required={field.required} defaultValue={first}>
          {/* a required choice is made on purpose, not left at the first value */}
          <option value="" disabled={field.required}>
            —
          </option>
          {field.options.map((value) => (
            <option key={value} value={value}>
              {optionLabel(field, value)}
            </option>
          ))}
        </select>
      );
    }
    if (field.type === "number") {
      return <input name={name} type="number" inputMode="numeric" required={field.required} min={field.min ?? undefined} max={field.max} />;
    }
    if (field.type === "date") return <input name={name} type="date" required={field.required} />;
    if (field.type === "url") return <input name={name} type="url" required={field.required} maxLength={field.max} placeholder="https://" />;
    if (field.max >= LONG_TEXT) return <textarea name={name} rows={3} required={field.required} maxLength={field.max} />;
    return <input name={name} required={field.required} maxLength={field.max} />;
  }

  return (
    <form className="apply-card apply-form" onSubmit={onSubmit}>
      <div className="field-row">
        {direction.company !== "none" && (
          <label className="field">
            <span>
              {tf("company")} {direction.company === "optional" && optional}
            </span>
            <input name="company" required={direction.company === "required"} minLength={2} maxLength={200} autoComplete="organization" />
          </label>
        )}
        <label className="field">
          <span>{direction.company === "none" ? t("name") : tf("contactName")}</span>
          <input name="contact_name" required minLength={2} maxLength={200} autoComplete="name" />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>{tf("phone")}</span>
          <PhoneInput name="phone" required autoComplete="tel" placeholder="+34 612 345 678" aria-invalid={error === "phone"} />
          {error === "phone" && <small className="field-error">{tf("errorPhone")}</small>}
        </label>
        <label className="field">
          <span>
            {tf("email")} {optional}
          </span>
          <input name="email" type="email" autoComplete="email" />
        </label>
      </div>
      <fieldset className="field">
        <legend>{tf("messenger")}</legend>
        <div className="choice-pills">
          {MESSENGERS.map(([value, words]) => (
            <button
              key={value}
              type="button"
              className={messenger === value ? "pill pill--active" : "pill"}
              aria-pressed={messenger === value}
              onClick={() => setMessenger(value)}
            >
              {tApply(words)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="field-row">
        {direction.fields.map((field) => (
          <label key={field.key} className="field">
            <span>
              {label(field)} {!field.required && optional}
            </span>
            {input(field)}
          </label>
        ))}
        <label className="field">
          <span>
            {tf("province")} {optional}
          </span>
          <SearchSelect
            name="province_id"
            options={provinces}
            placeholder={tf("typeToFind")}
            pickFromList={tf("pickFromList")}
            noMatches={tf("noMatches")}
          />
        </label>
      </div>
      <label className="field">
        <span>
          {t(`directions.${key}.text` as "directions.realty.text")} {optional}
        </span>
        <textarea name="text" rows={4} maxLength={3000} />
      </label>
      {key === "legal" && <p className="muted small">{t("legalNote")}</p>}
      {key === "services" && <p className="muted small">{t("partner")}</p>}
      <label className="consent">
        <input type="checkbox" name="consent" required />
        <span>
          {tApply.rich("consent", {
            policy: (chunks) => (
              <Link href={localizedPath(locale, { type: "static", key: "privacy" })} target="_blank">
                {chunks}
              </Link>
            ),
          })}
        </span>
      </label>
      <Honeypot />
      {human.slot}
      {(error === "generic" || error === "captcha") && (
        <p className="form-error" role="alert">
          {error === "captcha" ? tApply("errorCaptcha") : tf("errorGeneric")}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={status === "sending"}>
        {status === "sending" ? tf("submitting") : tf("submit")}
      </button>
    </form>
  );
}
