"use client";

import { Heart, House, type LucideIcon, Search, UserRound } from "lucide-react";
import Link from "@/components/SiteLink";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { asLocale } from "@/i18n/routing";
import { knownHere } from "@/lib/me";
import { type AppRoute, localizedPath } from "@/lib/routes";

import { openContactWidget } from "./ContactWidget";
import { useMe } from "./MeProvider";
import { SavedCount } from "./saved/SavedCount";

type Item = { key: "home" | "search" | "saved" | "account"; route: AppRoute; query?: string; icon: LucideIcon };

const BEFORE_HELP: Item[] = [
  { key: "home", route: { type: "home" }, icon: House },
  { key: "search", route: { type: "search" }, icon: Search },
];
const AFTER_HELP: Item[] = [
  { key: "saved", route: { type: "static", key: "account" }, query: "?tab=saved", icon: Heart },
  { key: "account", route: { type: "static", key: "account" }, icon: UserRound },
];

/** The cat from the floating contact button: on phones it lives here instead of over the page. */
function HelpCat() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <path
        d="M5 9l1.5-5 3.5 3h4l3.5-3L19 9c1 1.5 1.5 3 1.5 4.5C20.5 18 16.6 20 12 20s-8.5-2-8.5-6.5C3.5 12 4 10.5 5 9z"
        fill="#fff8ee"
      />
      <circle cx="9.3" cy="12.5" r="1.1" fill="#2a2d35" />
      <circle cx="14.7" cy="12.5" r="1.1" fill="#2a2d35" />
    </svg>
  );
}

/** Mobile bottom navigation (spec §4): Home, Search, Help, Saved, Account. Hidden on desktop by CSS. */
export function BottomNav() {
  const t = useTranslations("nav");
  const tHeader = useTranslations("header");
  const locale = asLocale(useLocale());
  const pathname = decodeURIComponent(usePathname());
  const { account, returning } = useMe();
  // a guest's last item says what it does: "Sign in", and leads to the page with both tabs
  const guest = !knownHere(account, returning);

  const link = (item: Item) => {
    const { key, query = "", icon: Icon } = item;
    const signIn = guest && key === "account";
    const route: AppRoute = signIn ? { type: "static", key: "login" } : item.route;
    const href = localizedPath(locale, route);
    // the account page holds "saved" too: highlight the account item there
    const active = route.type === "home" ? pathname === href : key !== "saved" && pathname.startsWith(href);
    return (
      <Link
        key={key}
        href={`${href}${query}`}
        className={active ? "bottom-nav-item bottom-nav-item--active" : "bottom-nav-item"}
        aria-current={active ? "page" : undefined}
      >
        <span className="bottom-nav-icon">
          <Icon size={21} aria-hidden />
          {key === "saved" && <SavedCount />}
        </span>
        <span>{signIn ? tHeader("signIn") : t(key)}</span>
      </Link>
    );
  };

  return (
    <nav className="bottom-nav" aria-label={t("home")}>
      {BEFORE_HELP.map(link)}
      <button type="button" className="bottom-nav-item bottom-nav-help" onClick={openContactWidget}>
        <span className="bottom-nav-help__cat">
          <HelpCat />
        </span>
        <span>{t("help")}</span>
      </button>
      {AFTER_HELP.map(link)}
    </nav>
  );
}
