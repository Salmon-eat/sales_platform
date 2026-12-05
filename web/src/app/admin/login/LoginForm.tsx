"use client";

import Script from "next/script";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";

import { devLogin, googleLogin, type LoginState, passwordLogin } from "../actions";
import { AdminLocaleSwitch } from "../AdminLocaleSwitch";

type GoogleId = {
  initialize: (options: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
  renderButton: (el: HTMLElement, options: Record<string, string | number>) => void;
};
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

type Props = { googleClientId: string | null; devLogin: boolean; passwordLogin: boolean };

/** "Sign in with Google" (admin spec §1); while the site is being built also a name and password. */
export function LoginForm({ googleClientId, devLogin: devEnabled, passwordLogin: passwordEnabled }: Props) {
  const t = useTranslations("admin.login");
  const locale = useLocale();
  const [googleState, setGoogleState] = useState<LoginState>({});
  const [pending, startTransition] = useTransition();
  const [devState, devAction, devPending] = useActionState<LoginState, FormData>(devLogin, {});
  const [passwordState, passwordAction, passwordPending] = useActionState<LoginState, FormData>(passwordLogin, {});
  const [scriptReady, setScriptReady] = useState(false);
  const button = useRef<HTMLDivElement>(null);

  const onCredential = useCallback(({ credential }: { credential: string }) => {
    startTransition(async () => setGoogleState(await googleLogin(credential)));
  }, []);

  useEffect(() => {
    const google = window.google?.accounts.id;
    if (!scriptReady || !google || !googleClientId || !button.current) return;
    google.initialize({ client_id: googleClientId, callback: onCredential });
    google.renderButton(button.current, { theme: "outline", size: "large", text: "signin_with", locale, width: 300 });
  }, [scriptReady, googleClientId, onCredential, locale]);

  const error = googleState.error ?? devState.error ?? passwordState.error;

  return (
    <div className="login-screen">
      {googleClientId && (
        <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setScriptReady(true)} />
      )}
      <div className="login">
        <span className="logo">
          bazar<span>cito</span>
        </span>
        <h1>{t("title")}</h1>
        {googleClientId ? (
          <div className="login-google" ref={button} aria-busy={pending} />
        ) : (
          !devEnabled && !passwordEnabled && <p className="login-hint">{t("unavailable")}</p>
        )}
        {pending && <p className="login-hint">{t("checking")}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {passwordEnabled && (
          // submitted by hand: a form action would empty the fields, and the name should survive a wrong password
          <form
            className="login-dev"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              startTransition(() => passwordAction(data));
            }}
          >
            <input name="login" placeholder={t("login")} autoComplete="username" required />
            <input name="password" type="password" placeholder={t("password")} autoComplete="current-password" required />
            <button type="submit" className="btn btn--primary" disabled={passwordPending}>
              {passwordPending ? t("signingIn") : t("byPassword")}
            </button>
          </form>
        )}
        {devEnabled && (
          <form action={devAction} className="login-dev">
            <input name="email" type="email" placeholder={t("email")} autoComplete="username" required />
            <button type="submit" className="btn btn--ghost" disabled={devPending}>
              {devPending ? t("signingIn") : t("byEmail")}
            </button>
          </form>
        )}
        <AdminLocaleSwitch />
      </div>
    </div>
  );
}
