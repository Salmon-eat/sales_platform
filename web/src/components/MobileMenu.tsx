"use client";

import { ChevronDown, ChevronRight, Menu, Plus, SlidersHorizontal, X } from "lucide-react";
import Link from "@/components/SiteLink";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { asLocale } from "@/i18n/routing";
import { iconByName } from "@/lib/category-icons";
import { knownHere } from "@/lib/me";
import { localizedPath, registerPath } from "@/lib/routes";
import { currentSection, type MenuLink, type MenuSection } from "@/lib/side-menu";

import { useMe } from "./MeProvider";
import { openFilters } from "./search/FiltersSheet";
import { ThemeToggle } from "./ThemeToggle";

type Words = { open: string; title: string; close: string; filters: string; expand: string; seeAll: string; theme: string };

type Props = {
  /** each with the icon of its card on the home page */
  sections: (MenuSection & { icon: ReactNode })[];
  pro: { href: string; label: string };
  post: { href: string; label: string };
  words: Words;
};

/**
 * Phones: a menu button left of the logo that slides in a side menu with the sections, the kinds each one
 * opens into, the filters of the list on screen, PRO and "post an ad". It stands in for the row of section
 * tabs, which phones do not show. Hidden on wider screens by CSS.
 */
export function MobileMenu({ sections, pro, post, words }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = decodeURIComponent(usePathname());
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const [hasFilters, setHasFilters] = useState(false);
  // one section lit at a time: the advisers' address lies inside the services', and both lit up
  const current = currentSection(sections, pathname);

  // a link that leads to another page closes the menu once it is there
  useEffect(() => dialog.current?.close(), [pathname]);

  function show() {
    // the filters item is offered on pages that have filters; the section on screen starts unfolded
    setHasFilters(Boolean(document.querySelector(".search-filters")));
    setUnfolded(current?.key ?? null);
    dialog.current?.showModal();
  }

  function close() {
    dialog.current?.close();
  }

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    // a tap on the shade beside the panel lands on the dialog itself; a tap on a link closes it at once
    if (event.target === event.currentTarget || (event.target as Element).closest("a")) close();
  }

  return (
    <>
      <button type="button" className="icon-button menu-button" aria-label={words.open} aria-haspopup="dialog" onClick={show}>
        <Menu size={22} />
      </button>
      <dialog ref={dialog} className="side-menu" aria-label={words.title} onClick={onClick}>
        <div className="side-menu__head">
          <strong>{words.title}</strong>
          <button type="button" className="icon-button" aria-label={words.close} onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="side-menu__body">
          {hasFilters && (
            <button
              type="button"
              className="side-menu__filters"
              onClick={() => {
                close();
                openFilters();
              }}
            >
              <SlidersHorizontal size={18} aria-hidden />
              {words.filters}
            </button>
          )}
          <nav aria-label={words.title}>
            <ul className="side-menu__sections">
              {sections.map((section) => {
                const open = unfolded === section.key;
                return (
                  <li key={section.key} className={open ? "side-menu__section side-menu__section--open" : "side-menu__section"}>
                    <div className="side-menu__row">
                      <Link href={section.href} aria-current={section.key === current?.key ? "page" : undefined}>
                        {section.icon}
                        <span>{section.label}</span>
                      </Link>
                      {section.groups.length > 0 && (
                        <button
                          type="button"
                          className={open ? "side-menu__fold side-menu__fold--open" : "side-menu__fold"}
                          aria-expanded={open}
                          aria-label={`${words.expand}: ${section.label}`}
                          onClick={() => setUnfolded(open ? null : section.key)}
                        >
                          <ChevronDown size={18} aria-hidden />
                        </button>
                      )}
                    </div>
                    {open && (
                      <div className="side-menu__kinds">
                        <Link href={section.href} className="side-menu__all">
                          {words.seeAll}
                        </Link>
                        {section.groups.map((group) => {
                          if (!group.title) return <Links key={group.key} links={group.links} />;
                          const Icon = iconByName(group.icon);
                          return (
                            <details key={group.key} className="side-menu__family">
                              <summary>
                                <Icon size={22} strokeWidth={1.8} aria-hidden />
                                <span>{group.title}</span>
                                <ChevronDown size={18} className="side-menu__family-chevron" aria-hidden />
                              </summary>
                              <Links links={group.links} />
                            </details>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
        <div className="side-menu__foot">
          <GuestButtons />
          <Link href={pro.href} className="side-menu__pro">
            {pro.label}
          </Link>
          <Link href={post.href} className="btn btn--primary side-menu__post">
            <Plus size={16} aria-hidden />
            {post.label}
          </Link>
          <div className="side-menu__theme">
            <span>{words.theme}</span>
            <ThemeToggle />
          </div>
        </div>
      </dialog>
    </>
  );
}

function Links({ links }: { links: MenuLink[] }) {
  return (
    <ul className="side-menu__links">
      {links.map((link) => (
        <li key={link.href}>
          <Link href={link.href}>
            <span>{link.label}</span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Phones have no room in the header for "Sign in" and "Register": a guest finds both in the menu. */
function GuestButtons() {
  const t = useTranslations("header");
  const locale = asLocale(useLocale());
  const { account, returning } = useMe();
  if (knownHere(account, returning)) return null;
  return (
    <div className="side-menu__guest">
      <Link href={localizedPath(locale, { type: "static", key: "login" })} className="btn btn--outline">
        {t("signIn")}
      </Link>
      <Link href={registerPath(locale)} className="btn btn--outline">
        {t("register")}
      </Link>
    </div>
  );
}
