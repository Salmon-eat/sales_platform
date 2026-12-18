import {
  Bell,
  FileText,
  Heart,
  House,
  Layers,
  type LucideIcon,
  MessageCircle,
  Settings,
  UserRound,
} from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { myChats } from "@/app/[locale]/chat-actions";
import { getMyCompany, getProDirections } from "@/app/[locale]/company-actions";
import { myCandidates } from "@/app/[locale]/employer-actions";
import { getResume } from "@/app/[locale]/resume-actions";
import { mySearches } from "@/app/[locale]/search-actions";
import { AccountGuest, AccountSettings, ProfileForm } from "@/components/account/AccountPanel";
import { AccountOverview, AccountSide } from "@/components/account/AccountOverview";
import { AccountSwitches } from "@/components/account/AccountSwitches";
import { Avatar } from "@/components/account/Avatar";
import { Candidates } from "@/components/account/Candidates";
import { Chats } from "@/components/account/Chats";
import { CompanyForm } from "@/components/account/CompanyForm";
import { MyAds } from "@/components/account/MyAds";
import { Orders } from "@/components/account/Orders";
import { ResumeForm } from "@/components/account/ResumeForm";
import { SavedSearches } from "@/components/account/SavedSearches";
import { PageHero } from "@/components/content/PageHero";
import { MeSync } from "@/components/MeProvider";
import { KeptListings } from "@/components/saved/KeptListings";
import type { Locale } from "@/i18n/routing";
import { getAccount } from "@/lib/account";
import {
  ACCOUNT_SECTIONS,
  type AccountSection,
  accountSection,
  accountSectionHref,
  GUEST_SECTIONS,
} from "@/lib/account-sections";
import { getPopularLocations, getTaxonomy, orFallback } from "@/lib/api";
import { spokenLanguages } from "@/lib/spoken-languages";
import { localizedPath } from "@/lib/routes";
import type { Account } from "@/lib/types";

const ICONS: Record<AccountSection, LucideIcon> = {
  overview: House,
  profile: UserRound,
  ads: Layers,
  saved: Heart,
  messages: MessageCircle,
  requests: FileText,
  notifications: Bell,
  settings: Settings,
};

/** The towns a resume or a firm can name, by name in the page's language. */
async function townsOf(locale: Locale) {
  return (await orFallback(getPopularLocations(locale, 50), []))
    .filter((place): place is typeof place & { id: number } => typeof place.id === "number")
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** One section's content; each loads only what it shows. */
async function SectionBody({ section, account, locale, base }: {
  section: AccountSection;
  account: Account;
  locale: Locale;
  base: string;
}) {
  const t = await getTranslations("account");
  switch (section) {
    case "overview": {
      const [chats, candidates, resume, firm] = await Promise.all([
        myChats(locale),
        myCandidates(locale),
        getResume(locale),
        getMyCompany(locale),
      ]);
      return (
        <AccountOverview
          account={account}
          locale={locale}
          base={base}
          chats={chats}
          candidates={candidates}
          hasResume={resume !== null}
          firmName={firm?.name ?? null}
        />
      );
    }
    case "profile": {
      const [resume, firm, directionOptions, taxonomy, towns] = await Promise.all([
        getResume(locale),
        getMyCompany(locale),
        getProDirections(),
        orFallback(getTaxonomy(locale), { sections: [] }),
        townsOf(locale),
      ]);
      return (
        <>
          <ProfileForm account={account} />
          <div id="resume">
            <ResumeForm initial={resume} cities={towns} spoken={spokenLanguages(taxonomy)} />
          </div>
          <div id="business">
            <CompanyForm initial={firm} directionOptions={directionOptions} taxonomy={taxonomy} cities={towns} />
          </div>
        </>
      );
    }
    case "ads": {
      const [candidates, taxonomy] = await Promise.all([
        myCandidates(locale),
        orFallback(getTaxonomy(locale), { sections: [] }),
      ]);
      return (
        <>
          <MyAds locale={locale} />
          <Candidates initial={candidates} spoken={spokenLanguages(taxonomy)} />
          <Orders locale={locale} />
        </>
      );
    }
    case "saved":
      return (
        <>
          <KeptListings kind="saved" />
          <SavedSearches initial={await mySearches()} />
        </>
      );
    case "messages":
      return <Chats initial={await myChats(locale)} />;
    case "requests":
      return (
        <section>
          <h2>{t("cabinet.nav.requests")}</h2>
          <KeptListings kind="applied" />
        </section>
      );
    case "notifications":
      return (
        <section className="account-profile">
          <h2>{t("cabinet.nav.notifications")}</h2>
          <AccountSwitches account={account} />
          <p className="muted small">{t("cabinet.newsletterText")}</p>
        </section>
      );
    case "settings":
      return <AccountSettings />;
  }
}

/** The person's own corner: a side menu of sections, the chosen one in the middle and, on the overview,
 * the PRO invitation and the notice switch on the right. A guest gets the lists this browser keeps. */
export async function AccountPage({ locale, title, tab }: { locale: Locale; title: string; tab?: string }) {
  const account = await getAccount();
  const section = accountSection(tab, account !== null);
  const t = await getTranslations("account.cabinet");
  const base = localizedPath(locale, { type: "static", key: "account" });
  const crumbs = [{ name: "Citobazar", href: localizedPath(locale, { type: "home" }) }];
  const sections = account ? ACCOUNT_SECTIONS : GUEST_SECTIONS;
  const withSide = account !== null && section === "overview";

  return (
    <>
      <PageHero crumbs={crumbs} title={title} />
      <div className={withSide ? "container cabinet cabinet--side" : "container cabinet"}>
        {/* the header loads the visitor in the browser: sign-out and a new name here must reach it */}
        <MeSync accountId={account?.id ?? null} name={account?.name || null} />
        <aside className="cabinet-nav">
          {account && (
            <div className="cabinet-nav__who">
              <Avatar account={account} size={52} />
              <div>
                <strong>{account.name || account.email}</strong>
                <small>{t("personal")}</small>
              </div>
            </div>
          )}
          <nav aria-label={title}>
            <ul>
              {sections.map((key) => {
                const Icon = ICONS[key];
                const current = key === section;
                return (
                  <li key={key}>
                    <Link
                      href={accountSectionHref(base, key)}
                      className={current ? "cabinet-nav__link cabinet-nav__link--active" : "cabinet-nav__link"}
                      aria-current={current ? "page" : undefined}
                    >
                      <Icon size={19} aria-hidden />
                      {t(`nav.${key}`)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>
        <div className="cabinet-main">
          {account ? (
            <SectionBody section={section} account={account} locale={locale} base={base} />
          ) : section === "overview" ? (
            <AccountGuest locale={locale} />
          ) : (
            <KeptListings kind={section === "saved" ? "saved" : "applied"} />
          )}
        </div>
        {withSide && <AccountSide account={account} locale={locale} base={base} />}
      </div>
    </>
  );
}
