"use client";

import Link from "@/components/SiteLink";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { type AdminArea, canOpen } from "@/lib/admin-roles";
import type { UserRole } from "@/lib/types";

type Key =
  | "dashboard"
  | "applications"
  | "requests"
  | "moderation"
  | "companies"
  | "reports"
  | "reviews"
  | "orders"
  | "tariffs"
  | "subscriptions"
  | "posts"
  | "listings"
  | "links"
  | "searchWords"
  | "stopWords"
  | "otherProfessions"
  | "content"
  | "letters"
  | "emails"
  | "campaigns"
  | "people"
  | "users";
type Item = { href: string; label: Key; area: AdminArea; also?: string[] };

// admin spec §2: admin-only items go at the bottom; each role sees only what it can open.
const ITEMS: Item[] = [
  { href: "/admin", label: "dashboard", area: "staff" },
  { href: "/admin/applications", label: "applications", area: "staff" },
  { href: "/admin/requests", label: "requests", area: "staff" },
  { href: "/admin/moderation", label: "moderation", area: "team" },
  { href: "/admin/companies", label: "companies", area: "staff" },
  { href: "/admin/reports", label: "reports", area: "team" },
  { href: "/admin/reviews", label: "reviews", area: "team" },
  { href: "/admin/listings", label: "listings", area: "staff" },
  { href: "/admin/orders", label: "orders", area: "staff" },
  { href: "/admin/tariffs", label: "tariffs", area: "staff" },
  { href: "/admin/subscriptions", label: "subscriptions", area: "staff" },
  { href: "/admin/posts", label: "posts", area: "staff" },
  { href: "/admin/links", label: "links", area: "staff" },
  { href: "/admin/search-words", label: "searchWords", area: "staff" },
  { href: "/admin/stop-words", label: "stopWords", area: "staff" },
  { href: "/admin/other-professions", label: "otherProfessions", area: "staff" },
  { href: "/admin/content", label: "content", area: "staff" },
  { href: "/admin/letters", label: "letters", area: "staff" },
  { href: "/admin/emails", label: "emails", area: "admin" },
  { href: "/admin/campaigns", label: "campaigns", area: "admin" },
  { href: "/admin/people", label: "people", area: "admin" },
  { href: "/admin/users", label: "users", area: "admin" },
];

export function AdminNav({ role }: { role: UserRole }) {
  const t = useTranslations("admin.shell");
  const pathname = usePathname();
  const active = (item: Item) =>
    [item.href, ...(item.also ?? [])].some((href) => (href === "/admin" ? pathname === href : pathname.startsWith(href)));

  const render = (item: Item) => (
    <Link
      key={item.href}
      href={item.href}
      className={active(item) ? "admin-nav-item admin-nav-item--active" : "admin-nav-item"}
      aria-current={active(item) ? "page" : undefined}
    >
      {t(item.label)}
    </Link>
  );

  return (
    <nav className="admin-nav" aria-label={t("nav")}>
      {ITEMS.filter((item) => canOpen(role, item.area)).map(render)}
    </nav>
  );
}
