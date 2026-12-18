"use client";

import { Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";

import {
  requestCode,
  signInWithCode,
  signInWithGoogle,
} from "@/app/[locale]/account-actions";
import { useHumanCheck } from "@/components/antibot";
import Link from "@/components/SiteLink";
import { asLocale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import { useFavorites } from "@/lib/saved";
import { usePendingRouter } from "@/lib/use-pending-router";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

type Step = "email" | "code";

/** Sign in without a password: a code by email, or the Google button. */
export function SignInForm({ next }: { next?: string }) {
  const t = useTranslations("signIn");
  const locale = asLocale(useLocale());
  const router = usePendingRouter();
  const favorites = useFavorites();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the Google button can be switched on and still not appear (Google offline):
  // we only show its place, and the "or" line, once it is really there
  const [googleShown, setGoogleShown] = useState(false);
  // the separate newsletter box, unticked: Google's callback is set up once, so it reads a ref
  const newsletter = useRef(false);
  const googleBox = useRef<HTMLDivElement>(null);
  const human = useHumanCheck(locale);

  const done = () =>
    router.replace(
      next || localizedPath(locale, { type: "static", key: "account" }),
    );

  // Google's own button: it hands us a signed token, the API checks it
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !googleBox.current) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const id = window.google?.accounts.id;
      if (!id || !googleBox.current) return;
      id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async ({ credential }: { credential: string }) => {
          setBusy(true);
          const result = await signInWithGoogle(
            credential,
            locale,
            favorites.ids,
            newsletter.current,
          );
          setBusy(false);
          if (result.ok) done();
          else setError(result.error ?? "generic");
        },
      });
      id.renderButton(googleBox.current, {
        theme: "outline",
        size: "large",
        width: 320,
        locale,
      });
      setGoogleShown(googleBox.current.childElementCount > 0);
    };
    document.head.appendChild(script);
    return () => script.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  async function askCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await requestCode(email.trim(), locale, human.token());
    human.reset();
    setBusy(false);
    if (result.ok) setStep("code");
    else setError(result.error ?? "generic");
  }

  async function enterCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(
      new FormData(event.currentTarget).get("code") ?? "",
    ).trim();
    setBusy(true);
    setError(null);
    const result = await signInWithCode(
      email.trim(),
      code,
      locale,
      favorites.ids,
      newsletter.current,
    );
    setBusy(false);
    if (result.ok) done();
    else setError(result.error ?? "generic");
  }

  return (
    <div className="sign-in">
      <h1>{t("title")}</h1>
      <p className="muted">{t("subtitle")}</p>

      {GOOGLE_CLIENT_ID && (
        <div
          ref={googleBox}
          className="sign-in__google"
          hidden={!googleShown}
        />
      )}
      {googleShown && <div className="sign-in__or">{t("or")}</div>}

      {step === "email" ? (
        <form className="sign-in__form" onSubmit={askCode}>
          <label className="field">
            <span>{t("email")}</span>
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("emailPlaceholder")}
            />
          </label>
          {human.slot}
          <button
            type="submit"
            className="btn btn--primary btn--lg btn--block"
            disabled={busy}
          >
            <Mail size={16} aria-hidden /> {busy ? t("sending") : t("sendCode")}
          </button>
        </form>
      ) : (
        <form className="sign-in__form" onSubmit={enterCode}>
          <p className="sign-in__sent">{t("sentTo", { email })}</p>
          <label className="field">
            <span>{t("code")}</span>
            <input
              name="code"
              required
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              autoFocus
              autoComplete="one-time-code"
              placeholder="123456"
            />
          </label>
          <button
            type="submit"
            className="btn btn--primary btn--lg btn--block"
            disabled={busy}
          >
            {busy ? t("checking") : t("signIn")}
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() => setStep("email")}
          >
            {t("changeEmail")}
          </button>
        </form>
      )}

      {error && (
        <p className="form-error" role="alert">
          {t(`errors.${error}` as "errors.generic")}
        </p>
      )}
      <label className="check sign-in__newsletter">
        <input type="checkbox" onChange={(e) => (newsletter.current = e.currentTarget.checked)} />
        <span>{t("newsletter")}</span>
      </label>
      <p className="sign-in__legal muted small">
        {t.rich("legal", {
          link: (chunks) => (
            <Link
              href={localizedPath(locale, { type: "static", key: "privacy" })}
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
