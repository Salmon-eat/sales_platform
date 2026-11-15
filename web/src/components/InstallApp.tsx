"use client";

import { Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const HIDDEN_KEY = "cb_install_hidden";

/**
 * Keeps the service worker registered and, once the browser reports the site as installable, offers
 * to install it. A visitor who declines is not asked again on this device.
 */
export function InstallApp() {
  const t = useTranslations("install");
  const [event, setEvent] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
      return;
    }
    // dev: file names under /_next/static don't change between edits, so the worker's cache-first
    // would serve stale CSS/JS forever, so unregister the worker and clear its caches instead
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => registrations.forEach((registration) => registration.unregister()))
      .catch(() => undefined);
    if ("caches" in window) {
      caches
        .keys()
        .then((names) => names.filter((name) => name.startsWith("citobazar-")).forEach((name) => caches.delete(name)))
        .catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const hidden = (() => {
      try {
        return localStorage.getItem(HIDDEN_KEY) === "1";
      } catch {
        return false;
      }
    })();
    if (hidden) return;

    const onPrompt = (raw: Event) => {
      raw.preventDefault();
      setEvent(raw as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function hide() {
    setEvent(null);
    try {
      localStorage.setItem(HIDDEN_KEY, "1");
    } catch {
      // private window: ask again next time
    }
  }

  async function install() {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    hide();
  }

  if (!event) return null;

  return (
    <div className="install-bar" role="dialog" aria-label={t("title")}>
      <div>
        <strong>{t("title")}</strong>
        <p className="muted small">{t("text")}</p>
      </div>
      <button type="button" className="btn btn--primary btn--sm" onClick={install}>
        <Download size={15} aria-hidden /> {t("install")}
      </button>
      <button type="button" className="icon-button" onClick={hide} aria-label={t("later")}>
        <X size={18} />
      </button>
    </div>
  );
}
