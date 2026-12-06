"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Honeypot, honeypotValue, useHumanCheck } from "@/components/antibot";
import { PhoneInput } from "@/components/PhoneInput";
import { asLocale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import type { EmployerRequestOptions } from "@/lib/types";

const MESSENGERS = [
  ["phone", "messengerPhone"],
  ["whatsapp", "messengerWhatsapp"],
  ["viber", "messengerViber"],
] as const;

const CONTRACTS = ["indefinido", "temporal", "fijo_discontinuo"] as const;
const PERIODS = ["month", "week", "day", "hour"] as const;

/** A company's request for staff (spec §1, PRO-004): what it needs in fields the team can sort by;
 * a manager then finds people or publishes the job. */
export function EmployerRequestForm({ options }: { options: EmployerRequestOptions }) {
  const t = useTranslations("publishForm");
  const tApply = useTranslations("apply");
  const tSearch = useTranslations("search");
  const tPost = useTranslations("post");
  const locale = asLocale(useLocale());
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<"phone" | "captcha" | "generic" | null>(null);
  const human = useHumanCheck(locale);
  const [messenger, setMessenger] = useState<(typeof MESSENGERS)[number][0]>("phone");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (k: string) => String(form.get(k) ?? "").trim();
    const number = (k: string) => (value(k) ? Number(value(k)) : null);
    const salary = number("salary_amount");
    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/v1/employer-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: value("company"),
          contact_name: value("contact_name"),
          phone: value("phone"),
          email: value("email") || null,
          messenger,
          category_id: number("category_id"),
          headcount: number("headcount"),
          province_id: number("province_id"),
          salary_amount: salary,
          salary_period: salary === null ? null : value("salary_period"),
          contract: value("contract") || null,
          start_on: value("start_on") || null,
          requirements: value("requirements"),
          text: value("text"),
          lang: locale,
          consent: form.get("consent") === "on",
          website: honeypotValue(form),
          captcha: human.token(),
        }),
      });
      human.reset();
      if (res.ok) return setStatus("sent");
      const body = await res.json().catch(() => null);
      if (body?.detail === "captcha") setError("captcha");
      else setError(body?.detail?.some?.((d: { loc?: string[] }) => d.loc?.includes("phone")) ? "phone" : "generic");
    } catch {
      setError("generic");
    }
    setStatus("idle");
  }

  // without the lists the required choices cannot be made: say so instead of a form that cannot be sent
  if (options.professions.length === 0 || options.provinces.length === 0) {
    return (
      <div className="apply-card" role="alert">
        <p>{t("unavailable")}</p>
        <a href="" className="btn btn--outline">
          {t("reload")}
        </a>
      </div>
    );
  }

  if (status === "sent") {
    return (
      <div className="apply-card apply-success" role="status">
        <CheckCircle2 size={40} aria-hidden />
        <h3>{t("successTitle")}</h3>
        <p>{t("successText")}</p>
      </div>
    );
  }

  return (
    <form className="apply-card apply-form" onSubmit={onSubmit}>
      <div className="field-row">
        <label className="field">
          <span>{t("company")}</span>
          <input name="company" required minLength={2} maxLength={200} autoComplete="organization" />
        </label>
        <label className="field">
          <span>{t("contactName")}</span>
          <input name="contact_name" required minLength={2} maxLength={200} autoComplete="name" />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>{t("phone")}</span>
          <PhoneInput name="phone" required autoComplete="tel" placeholder="+34 612 345 678" aria-invalid={error === "phone"} />
          {error === "phone" && <small className="field-error">{t("errorPhone")}</small>}
        </label>
        <label className="field">
          <span>
            {t("email")} <small className="muted">({t("optional")})</small>
          </span>
          <input name="email" type="email" autoComplete="email" />
        </label>
      </div>
      <fieldset className="field">
        <legend>{t("messenger")}</legend>
        <div className="choice-pills">
          {MESSENGERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={messenger === value ? "pill pill--active" : "pill"}
              aria-pressed={messenger === value}
              onClick={() => setMessenger(value)}
            >
              {tApply(label)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="field-row">
        <label className="field">
          <span>{t("profession")}</span>
          <select name="category_id" required defaultValue="">
            <option value="" disabled>
              {t("pick")}
            </option>
            {options.professions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("headcount")}</span>
          <input name="headcount" type="number" required min={1} max={500} defaultValue={1} inputMode="numeric" />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>{t("province")}</span>
          <select name="province_id" required defaultValue="">
            <option value="" disabled>
              {t("pick")}
            </option>
            {options.provinces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>
            {t("startOn")} <small className="muted">({t("optional")})</small>
          </span>
          <input name="start_on" type="date" />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>
            {t("salary")} <small className="muted">({t("optional")})</small>
          </span>
          <input name="salary_amount" type="number" min={0} max={1000000} inputMode="numeric" />
        </label>
        <label className="field">
          <span>{t("salaryPeriod")}</span>
          <select name="salary_period" defaultValue="month">
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                {tPost(`period_${period}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>
            {tSearch("contract")} <small className="muted">({t("optional")})</small>
          </span>
          <select name="contract" defaultValue="">
            <option value="">—</option>
            {CONTRACTS.map((contract) => (
              <option key={contract} value={contract}>
                {tSearch(`contract_${contract}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>
          {t("requirements")} <small className="muted">({t("optional")})</small>
        </span>
        <textarea name="requirements" rows={3} maxLength={2000} placeholder={t("requirementsPlaceholder")} />
      </label>
      <label className="field">
        <span>
          {t("text")} <small className="muted">({t("optional")})</small>
        </span>
        <textarea name="text" rows={3} maxLength={3000} placeholder={t("textPlaceholder")} />
      </label>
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
          {error === "captcha" ? tApply("errorCaptcha") : t("errorGeneric")}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={status === "sending"}>
        {status === "sending" ? t("submitting") : t("submit")}
      </button>
    </form>
  );
}
