"use client";

import { MessageSquare, UserRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { accountLabel, accountTitle, unreadBadge } from "@/lib/me";

import { useMe } from "./MeProvider";

type Props = { accountHref: string; chatsHref: string; loginHref: string };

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

export function HeaderAccountButton({ accountHref, loginHref }: Omit<Props, "chatsHref">) {
  const t = useTranslations("header");
  const { account } = useMe();
  return (
    <Link
      href={account ? accountHref : loginHref}
      className="btn btn--outline header-account"
      title={account ? accountTitle(account, t("account")) : t("signIn")}
    >
      <UserRound size={17} aria-hidden />
      <span>{account ? accountLabel(account, t("account")) : t("signIn")}</span>
    </Link>
  );
}
