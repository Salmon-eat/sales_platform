import { MailX } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { leaveNewsletter } from "@/app/[locale]/newsletter-actions";
import type { Locale } from "@/i18n/routing";
import type { NewsletterView } from "@/lib/newsletter";
import { localizedPath } from "@/lib/routes";

/** Where a newsletter letter's leave link leads: one button to leave (a button, so a mail scanner
 * opening the link does nothing), then how it went. No sign-in needed. */
export async function NewsletterPage({ locale, title, view }: { locale: Locale; title: string; view: NewsletterView }) {
  const t = await getTranslations("newsletter");
  const settings = `${localizedPath(locale, { type: "static", key: "account" })}?tab=notifications`;

  return (
    <div className="container static-page static-page--narrow newsletter-page">
      <h1>{title}</h1>
      {view.type === "leave" ? (
        <form action={leaveNewsletter} className="apply-card newsletter-page__card">
          <MailX size={40} aria-hidden />
          <p>{t("leaveText")}</p>
          <input type="hidden" name="token" value={view.token} />
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className="btn btn--primary btn--lg">
            {t("leaveButton")}
          </button>
        </form>
      ) : view.type === "result" ? (
        <div className="apply-card newsletter-page__card" role="status">
          <p>{t(`result.${view.result}`)}</p>
          <Link href={settings} className="btn btn--outline">
            {t("settings")}
          </Link>
        </div>
      ) : (
        <div className="apply-card newsletter-page__card">
          <p>{t("about")}</p>
          <Link href={settings} className="btn btn--outline">
            {t("settings")}
          </Link>
        </div>
      )}
    </div>
  );
}
