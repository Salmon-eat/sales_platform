"use client";

import { MessageSquare, UserRound } from "lucide-react";
import Link from "@/components/SiteLink";
import { useTranslations } from "next-intl";

import { accountButton, unreadBadge } from "@/lib/me";

import { useMe } from "./MeProvider";

type Props = { accountHref: string; chatsHref: string; loginHref: string; registerHref: string };

/** The messages icon (signed in only) and the account button. The server draws them as for a guest;
 * the visitor's own state arrives in the browser (see MeProvider). */
export function HeaderMessages({ chatsHref }: Pick<Props, "chatsHref">) {
  const t = useTranslations("header");
  const { account, unread } = useMe();
  if (!account) return null;
  const badge = unreadBadge(unread);
  return (
    <Link href={chatsHref} className="icon-button" aria-label={t("messages")}>
      <MessageSquare size={19} />
      {badge && <span className="icon-badge">{badge}</span>}
    </Link>
  );
}

/** "Sign in" and "Register" for a guest; one button to the account for someone known on this device. */
export function HeaderAccountButton({ accountHref, loginHref, registerHref }: Omit<Props, "chatsHref">) {
  const t = useTranslations("header");
  const { account, returning } = useMe();
  const { label, title, toAccount } = accountButton(account, returning, { account: t("account"), signIn: t("signIn") });
  return (
    <>
      <Link href={toAccount ? accountHref : loginHref} className="btn btn--outline header-account" title={title}>
        <UserRound size={17} aria-hidden />
        <span>{label}</span>
      </Link>
      {!toAccount && (
        <Link href={registerHref} className="btn header-register">
          {t("register")}
        </Link>
      )}
    </>
  );
}
