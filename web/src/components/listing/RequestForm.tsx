"use client";

import { CalendarClock, ClipboardList, ImagePlus, X } from "lucide-react";
import Link from "@/components/SiteLink";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";

import { Honeypot, honeypotValue, useHumanCheck } from "@/components/antibot";
import { useMe } from "@/components/MeProvider";
import { PhoneInput } from "@/components/PhoneInput";
import { asLocale } from "@/i18n/routing";
import { track } from "@/lib/analytics";
import {
  lastViewingDay,
  MAX_REQUEST_DESCRIPTION,
  MAX_REQUEST_LOCATION,
  MAX_REQUEST_PHOTOS,
  madridIso,
  madridToday,
  type RequestError,
  requestErrorOf,
} from "@/lib/contact-request";
import { shrinkPhoto } from "@/lib/photo-shrink";
import { localizedPath } from "@/lib/routes";
import type { RequestAction } from "@/lib/types";

type Props = {
  listingId: number;
  action: RequestAction;
  /** where a guest signs in and comes back to this ad */
  loginHref: string;
  chatsHref: string;
};

type Picked = { name: string; data: string };
type State = { status: "idle" | "sending" | "sent"; error?: RequestError };

/**
 * A viewing (a day and time) or a quote (the work, where, photos) asked of this ad's author only. Nothing
 * is paid through the site. An ad the team posted has no author to chat with: the request goes to the
 * managers, who call back, so the form also asks for a name and a phone.
 */
export function RequestForm({ listingId, action, loginHref, chatsHref }: Props) {
  const t = useTranslations("request");
  const tApply = useTranslations("apply");
  const locale = asLocale(useLocale());
  const id = useId();
  const signedIn = useMe().account !== null;
  const human = useHumanCheck(locale);
  const [state, setState] = useState<State>({ status: "idle" });
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [shrinking, setShrinking] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  const [open, setOpen] = useState(false);
  const viewing = action.kind === "viewing";
  const direct = action.route === "direct";
  const Icon = viewing ? CalendarClock : ClipboardList;

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const room = MAX_REQUEST_PHOTOS - photos.length;
    // the form waits for the photos: sending meanwhile would go without them
    setShrinking(true);
    const picked: Picked[] = [];
    let unreadable = false;
    for (const file of Array.from(files).slice(0, room)) {
      const data = await shrinkPhoto(file);
      if (data) picked.push({ name: file.name, data });
      else unreadable = true;
    }
    setShrinking(false);
    setPhotoError(unreadable);
    setPhotos((current) => [...current, ...picked].slice(0, MAX_REQUEST_PHOTOS));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (shrinking) return;
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim() || null;
    const proposedAt = viewing ? madridIso(String(form.get("date") ?? ""), String(form.get("time") ?? "")) : null;
    if (viewing && !proposedAt) return setState({ status: "idle", error: "proposed_at_out_of_range" });

    const request = viewing
      ? { kind: "viewing", proposed_at: proposedAt }
      : {
          kind: "quote",
          description: text("description"),
          location: text("location"),
          photos: photos.map((photo) => ({ data: photo.data })),
        };
    const body = direct
      ? request
      : {
          ...request,
          name: text("name"),
          phone: text("phone"),
          lang: locale,
          consent: form.get("consent") === "on",
          website: honeypotValue(form),
          captcha: human.token(),
        };
    const url = direct
      ? `/api/my/listings/${listingId}/requests?lang=${locale}`
      : `/v1/listings/${listingId}/agency-requests`;

    setState({ status: "sending" });
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!direct) human.reset();
      if (response.ok) {
        track("contact_click", { listing_id: listingId, props: { kind: `${action.kind}_request`, route: action.route } });
        setPhotos([]);
        return setState({ status: "sent" });
      }
      const detail = (await response.json().catch(() => null))?.detail;
      setState({ status: "idle", error: requestErrorOf(response.status, detail) });
    } catch {
      setState({ status: "idle", error: "generic" });
    }
  }

  const head = (
    <h3>
      <Icon size={15} aria-hidden /> {t(viewing ? "viewingTitle" : "quoteTitle")}
    </h3>
  );

  if (direct && !signedIn) {
    return (
      <div className="request-box">
        {head}
        <p className="muted small">{t(viewing ? "viewingText" : "quoteText")}</p>
        <p className="muted small">{t("signInFirst")}</p>
        <Link href={loginHref} className="btn btn--outline btn--block">
          {t("signIn")}
        </Link>
      </div>
    );
  }

  if (state.status === "sent") {
    return (
      <div className="request-box">
        {head}
        <p className="notice notice--ok">{t(direct ? "sentDirect" : "sentAgency")}</p>
        {direct && (
          <Link href={chatsHref} className="btn btn--outline btn--block">
            {t("toChats")}
          </Link>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <div className="request-box">
        {head}
        <p className="muted small">{t(viewing ? "viewingText" : "quoteText")}</p>
        <button type="button" className="btn btn--outline btn--block" onClick={() => setOpen(true)}>
          {t(viewing ? "viewingOpen" : "quoteOpen")}
        </button>
      </div>
    );
  }

  const field = (name: string) => `${id}-${name}`;
  return (
    <form className="request-box request-form" onSubmit={onSubmit}>
      {head}
      <p className="muted small">{t(viewing ? "viewingText" : "quoteText")}</p>

      {viewing ? (
        <div className="request-form__when">
          <label className="field" htmlFor={field("date")}>
            <span>{t("date")}</span>
            <input id={field("date")} name="date" type="date" required min={madridToday()} max={lastViewingDay()} />
          </label>
          <label className="field" htmlFor={field("time")}>
            <span>{t("time")}</span>
            <input id={field("time")} name="time" type="time" required step={900} />
          </label>
        </div>
      ) : (
        <>
          <label className="field" htmlFor={field("description")}>
            <span>{t("description")}</span>
            <textarea
              id={field("description")}
              name="description"
              rows={4}
              required
              maxLength={MAX_REQUEST_DESCRIPTION}
              placeholder={t("descriptionPlaceholder")}
            />
          </label>
          <label className="field" htmlFor={field("location")}>
            <span>{t("location")}</span>
            <input
              id={field("location")}
              name="location"
              required
              maxLength={MAX_REQUEST_LOCATION}
              placeholder={t("locationPlaceholder")}
            />
          </label>
          <div className="request-form__photos">
            {photos.map((photo, index) => (
              <span key={`${photo.name}-${index}`} className="request-form__photo">
                <img src={`data:image/jpeg;base64,${photo.data}`} alt="" />
                <button
                  type="button"
                  className="request-form__remove"
                  aria-label={t("removePhoto")}
                  onClick={() => setPhotos((current) => current.filter((_, i) => i !== index))}
                >
                  <X size={12} aria-hidden />
                </button>
              </span>
            ))}
            {photos.length < MAX_REQUEST_PHOTOS && !shrinking && (
              <label className="request-form__add">
                <ImagePlus size={16} aria-hidden /> {t("addPhoto", { max: MAX_REQUEST_PHOTOS })}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => {
                    void addPhotos(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
          {photoError && (
            <small className="field-error" role="alert">
              {t("errors.photo")}
            </small>
          )}
        </>
      )}

      {!direct && (
        <>
          <label className="field" htmlFor={field("name")}>
            <span>{tApply("name")}</span>
            <input id={field("name")} name="name" required minLength={2} maxLength={200} autoComplete="name" />
          </label>
          <label className="field" htmlFor={field("phone")}>
            <span>{tApply("phone")}</span>
            <PhoneInput id={field("phone")} name="phone" required autoComplete="tel" />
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
        </>
      )}

      {state.error && (
        <p className="form-error" role="alert">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <p className="muted small">{t(direct ? "onlyAuthor" : "managersCall")}</p>
      <button type="submit" className="btn btn--primary btn--block" disabled={state.status === "sending" || shrinking}>
        {state.status === "sending" ? t("sending") : t("send")}
      </button>
    </form>
  );
}
