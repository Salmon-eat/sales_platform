import { Heart, MessageSquare, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { asLocale } from "@/i18n/routing";
import { accountFetch, getAccount } from "@/lib/account";
import { getTaxonomy, orFallback } from "@/lib/api";
import type { FamilyKey } from "@/lib/message-keys";
import { localizedPath } from "@/lib/routes";
import { categoryMenuGroups, menuGroups, type MenuSection } from "@/lib/side-menu";
import { categoryKey } from "@/lib/taxonomy";

import { cardTarget, MAIN_CARDS } from "./home/main-cards";
import { HeaderScroll } from "./HeaderScroll";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { MobileMenu } from "./MobileMenu";
import { SavedCount } from "./saved/SavedCount";
import { Logo } from "./Logo";
import { SectionTabs, type Tab } from "./SectionTabs";
import { ThemeToggle } from "./ThemeToggle";

/** Light header (spec §11): logo, section links, language, saved, "post a job". Search lives on the pages. */
export async function Header() {
  const locale = asLocale(await getLocale());
  // the badge next to the messages icon; a guest has no conversations to count
  const unreadOf = async () =>
    (await getAccount()) ? ((await accountFetch<{ messages: number }>("/my/unread").catch(() => null))?.messages ?? 0) : 0;
  // the same directions as the photo cards on the home page, in their order (the client's six);
  // the sections' addresses come from the taxonomy. All of it is independent: asked at once.
  const [t, tCards, account, unread, taxonomy] = await Promise.all([
    getTranslations("header"),
    getTranslations("home.cards"),
    getAccount(),
    unreadOf(),
    orFallback(getTaxonomy(locale), { sections: [] }),
  ]);
  // no "everything" tab: the logo leads home, and the search there already covers the whole board
  const tabs: Tab[] = MAIN_CARDS.flatMap((card) => {
    const target = cardTarget(card, locale, taxonomy.sections);
    return target ? [{ key: card.key, href: target.href, label: tCards(`${card.key}.tab` as "choferes.tab") }] : [];
  });

  // the companies' service; until it has its own page the button leads to its banner on the home page
  const pro = { href: localizedPath(locale, { type: "agency", key: "pro" }), label: t("pro") };

  // phones: the same directions in a side menu, each opening into its kinds (from the taxonomy)
  const tMenu = await getTranslations("menu");
  const menu: MenuSection[] = MAIN_CARDS.flatMap((card) => {
    const target = cardTarget(card, locale, taxonomy.sections);
    if (!target) return [];
    const to = "section" in card.to ? card.to : null;
    const section = to ? taxonomy.sections.find((s) => s.key === to.section) : undefined;
    const category = to?.category ? section?.categories.find((c) => categoryKey(c) === to.category) : undefined;
    const familyTitle = (key: FamilyKey) => tMenu(`groups.${key}`);
    const groups = !section
      ? []
      : category
        ? categoryMenuGroups(section, category, locale, familyTitle)
        : menuGroups(section, locale, familyTitle);
    return [{ key: card.key, href: target.href, label: tCards(`${card.key}.title` as "choferes.title"), groups }];
  });

  return (
    <header className="site-header">
      <HeaderScroll />
      <div className="container header-row">
        <MobileMenu
          sections={menu}
          pro={pro}
          post={{ href: localizedPath(locale, { type: "static", key: "publish" }), label: tMenu("post") }}
          words={{
            open: tMenu("open"),
            title: tMenu("title"),
            close: tMenu("close"),
            filters: tMenu("filters"),
            expand: tMenu("expand"),
            seeAll: tMenu("seeAll"),
            theme: tMenu("theme"),
          }}
        />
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
