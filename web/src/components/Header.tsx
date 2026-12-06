import { Heart, MessageSquare, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { asLocale } from "@/i18n/routing";
import { accountFetch, getAccount } from "@/lib/account";
import { getHome, orFallback } from "@/lib/api";
import { localizedPath } from "@/lib/routes";

import { cardTarget, MAIN_CARDS } from "./home/main-cards";
import { HeaderScroll } from "./HeaderScroll";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { SavedCount } from "./saved/SavedCount";
import { Logo } from "./Logo";
import { SectionTabs, type Tab } from "./SectionTabs";
import { ThemeToggle } from "./ThemeToggle";

/** Light header (spec §11): logo, section links, language, saved, "post a job". Search lives on the pages. */
export async function Header() {
  const locale = asLocale(await getLocale());
  const t = await getTranslations("header");
  const tCards = await getTranslations("home.cards");
  const account = await getAccount();
  // the badge next to the messages icon; a guest has no conversations to count
  const unread = account
    ? ((await accountFetch<{ messages: number }>("/my/unread").catch(() => null))?.messages ?? 0)
    : 0;
  // the same directions as the photo cards on the home page, in their order (the client's six);
  // the sections' addresses come from the taxonomy
  const home = await orFallback(getHome(locale), null);
  // no "everything" tab: the logo leads home, and the search there already covers the whole board
  const tabs: Tab[] = MAIN_CARDS.flatMap((card) => {
    const target = cardTarget(card, locale, home?.sections ?? []);
    return target ? [{ key: card.key, href: target.href, label: tCards(`${card.key}.tab` as "choferes.tab") }] : [];
  });

  // the companies' service; until it has its own page the button leads to its banner on the home page
  const pro = { href: localizedPath(locale, { type: "agency", key: "pro" }), label: t("pro") };

  return (
    <header className="site-header">
      <HeaderScroll />
      <div className="container header-row">
        <Logo href={localizedPath(locale, { type: "home" })} />
        <SectionTabs tabs={tabs} pro={pro} />
        <div className="header-actions">
          <Suspense fallback={null}>
            <LocaleSwitcher />
          </Suspense>
          <ThemeToggle />
          {account && (
            <Link
              href={`${localizedPath(locale, { type: "static", key: "account" })}?tab=chats`}
              className="icon-button"
              aria-label={t("messages")}
            >
              <MessageSquare size={19} />
              {unread > 0 && <span className="icon-badge">{unread}</span>}
            </Link>
          )}
          {/* "header-extra": on phones the bottom menu already has Saved and Help */}
          <Link href={`${localizedPath(locale, { type: "static", key: "account" })}?tab=saved`} className="icon-button header-extra" aria-label={t("favorites")}>
            <Heart size={20} />
            <SavedCount />
          </Link>
          <Link
            href={localizedPath(locale, { type: "static", key: account ? "account" : "login" })}
            className="btn btn--outline header-account"
            title={account ? (account.name ?? account.email ?? t("account")) : t("signIn")}
          >
            <UserRound size={17} aria-hidden />
            <span>{account ? (account.name?.split(" ")[0] ?? t("account")) : t("signIn")}</span>
          </Link>
          <Link href={localizedPath(locale, { type: "static", key: "publish" })} className="btn btn--primary header-post">
            <Plus size={16} aria-hidden />
            <span>{t("post")}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
