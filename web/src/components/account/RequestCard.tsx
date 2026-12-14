"use client";

import { CalendarClock, ClipboardList } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { type RequestStepIn, stepRequest } from "@/app/[locale]/chat-actions";
import { asLocale } from "@/i18n/routing";
import {
  formatMadrid,
  lastViewingDay,
  madridIso,
  madridToday,
  orderedSteps,
  type RequestError,
  requestErrorOf,
} from "@/lib/contact-request";
import type { ChatDetail, ContactRequest, RequestStep } from "@/lib/types";

type Props = {
  chatId: number;
  request: ContactRequest;
  /** the chat as the API returned it after the step */
  onChanged: (chat: ChatDetail) => void;
};

/** A step that needs more than a press: another time, or the answer to a quote. */
type Asking = "counter" | "answer" | null;

/** A viewing or quote request inside the chat: what was asked, where it stands, the steps I may take. */
export function RequestCard({ chatId, request, onChanged }: Props) {
  const t = useTranslations("request");
  const locale = asLocale(useLocale());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [error, setError] = useState<RequestError | null>(null);
  const viewing = request.kind === "viewing";
  const Icon = viewing ? CalendarClock : ClipboardList;

  async function take(step: RequestStepIn) {
    setBusy(true);
    setError(null);
    const result = await stepRequest(chatId, request.id, step, locale);
    setBusy(false);
    if (result.ok) {
      setAsking(null);
      onChanged(result.chat);
    } else {
      setError(requestErrorOf(0, result.error));
    }
  }

  function press(action: RequestStep) {
    if (action === "counter" || action === "answer") return setAsking(action);
    if (action === "decline" && !window.confirm(t("declineConfirm"))) return;
    void take({ action, expected_version: request.version });
  }

  function sendMore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (asking === "counter") {
      const moment = madridIso(String(form.get("date") ?? ""), String(form.get("time") ?? ""));
      if (!moment) return setError("proposed_at_out_of_range");
      void take({ action: "counter", expected_version: request.version, proposed_at: moment });
    } else {
      const text = String(form.get("text") ?? "").trim();
      if (!text) return setError("answer_required");
      void take({ action: "answer", expected_version: request.version, text });
    }
  }

  return (
    <article className={`request-card request-card--${request.status}`}>
      <header className="request-card__head">
        <Icon size={15} aria-hidden />
        <strong>{t(viewing ? "kindViewing" : "kindQuote")}</strong>
        <span className="request-card__status">{t(`status.${request.status}`)}</span>
      </header>
      {request.proposed_at && (
        <p className="request-card__when">
          {formatMadrid(request.proposed_at, locale)} <small className="muted">{t("spainTime")}</small>
        </p>
      )}
      {request.description && <p className="request-card__text">{request.description}</p>}
      {request.location && <p className="muted small">{request.location}</p>}
      {request.photos.length > 0 && (
        <div className="request-card__photos">
          {request.photos.map((photo) => {
            const src = `/api/my/chats/${chatId}/requests/${request.id}/photos/${photo.id}`;
            return (
              <a key={photo.id} href={src} target="_blank" rel="noopener">
                <img src={src} alt="" width={photo.width} height={photo.height} loading="lazy" />
              </a>
            );
          })}
        </div>
      )}

      {asking ? (
        <form className="request-card__more" onSubmit={sendMore}>
          {asking === "counter" ? (
            <div className="request-form__when">
              <label className="field">
                <span>{t("date")}</span>
                <input name="date" type="date" required min={madridToday()} max={lastViewingDay()} />
              </label>
              <label className="field">
                <span>{t("time")}</span>
                <input name="time" type="time" required step={900} />
              </label>
            </div>
          ) : (
            <label className="field">
              <span>{t("answer")}</span>
              <textarea name="text" rows={3} maxLength={2000} required placeholder={t("answerPlaceholder")} />
            </label>
          )}
          <div className="request-card__steps">
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {t("send")}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsking(null)}>
              {t("cancel")}
            </button>
          </div>
        </form>
      ) : (
        request.actions.length > 0 && (
          <div className="request-card__steps">
            {orderedSteps(request.actions).map((action) => (
              <button
                key={action}
                type="button"
                className={action === "confirm" || action === "answer" ? "btn btn--primary btn--sm" : "btn btn--outline btn--sm"}
                disabled={busy}
                onClick={() => press(action)}
              >
                {t(`step.${action}`)}
              </button>
            ))}
          </div>
        )
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(`errors.${error}`)}
        </p>
      )}
    </article>
  );
}
