import { LogOut, UserRound } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { deleteAccount, signOut, updateProfile } from "@/app/[locale]/account-actions";
import { ConfirmSubmit } from "@/components/account/ConfirmSubmit";
import type { Locale } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import type { Account } from "@/lib/types";

/** The account page of a visitor who has not signed in: what signing in gives, and the way to it. */
export async function AccountGuest({ locale }: { locale: Locale }) {
  const t = await getTranslations("account");
  return (
    <div className="account-guest">
      <UserRound size={28} aria-hidden />
      <div>
        <strong>{t("guestTitle")}</strong>
        <p className="muted small">{t("guestText")}</p>
      </div>
      <Link href={localizedPath(locale, { type: "static", key: "login" })} className="btn btn--primary">
        {t("signIn")}
      </Link>
    </div>
  );
}

/** The person's name and phone, as sellers and employers see them. */
export async function ProfileForm({ account }: { account: Account }) {
  const t = await getTranslations("account");
  return (
    <section className="account-profile" id="profile">
      <h2>{t("cabinet.profileTitle")}</h2>
      <p className="muted small">{account.email}</p>
      <form action={updateProfile} className="account-profile__form">
        <label className="field">
          <span>{t("name")}</span>
          <input name="name" defaultValue={account.name ?? ""} maxLength={200} placeholder={t("namePlaceholder")} />
        </label>
        <label className="field">
          <span>{t("phone")}</span>
          <input name="phone" type="tel" defaultValue={account.phone ?? ""} placeholder="+34 612 345 678" />
        </label>
        <button type="submit" className="btn btn--primary btn--sm">
          {t("save")}
        </button>
      </form>
    </section>
  );
}

/** Leaving: sign out here, or delete the account for good (GDPR, no email needed). */
export async function AccountSettings() {
  const t = await getTranslations("account");
  return (
    <section className="account-profile">
      <h2>{t("cabinet.nav.settings")}</h2>
      <form action={signOut}>
        <button type="submit" className="btn btn--ghost-dark btn--sm">
          <LogOut size={15} aria-hidden /> {t("signOut")}
        </button>
      </form>
      <form action={deleteAccount} className="account-profile__danger">
        <p className="muted small">{t("cabinet.deleteText")}</p>
        <ConfirmSubmit question={t("deleteConfirm")} className="link-button link-button--danger">
          {t("delete")}
        </ConfirmSubmit>
      </form>
    </section>
  );
}
