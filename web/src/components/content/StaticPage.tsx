import { Clock, Mail, Phone } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { redirect } from "next/navigation";

import { myChats } from "@/app/[locale]/chat-actions";
import { getMyCompany, getProDirections } from "@/app/[locale]/company-actions";
import { myCandidates } from "@/app/[locale]/employer-actions";
import { getResume } from "@/app/[locale]/resume-actions";
import { mySearches } from "@/app/[locale]/search-actions";
import { AccountPanel } from "@/components/account/AccountPanel";
import { MeSync } from "@/components/MeProvider";
import { Candidates } from "@/components/account/Candidates";
import { Chats } from "@/components/account/Chats";
import { CompanyForm } from "@/components/account/CompanyForm";
import { MyAds } from "@/components/account/MyAds";
import { Orders } from "@/components/account/Orders";
import { SavedSearches } from "@/components/account/SavedSearches";
import { ResumeForm } from "@/components/account/ResumeForm";
import { SignInPage } from "@/components/account/SignInPage";
import { ApplicationSection } from "@/components/apply/ApplicationSection";
import { SpecialistsPage } from "@/components/specialists/SpecialistsPage";
import { PostPage } from "@/components/post/PostPage";
import { AccountTabs } from "@/components/saved/AccountTabs";
import type { Locale } from "@/i18n/routing";
import { getAccount } from "@/lib/account";
import { getContent, getPopularLocations, getTaxonomy, orFallback } from "@/lib/api";
import { getApplicationOptions, getEmployerRequestOptions } from "@/lib/application-options";
import { localizedPath, type StaticKey } from "@/lib/routes";
import { jsonLd } from "@/lib/seo";

import { EmployerRequestForm } from "./EmployerRequestForm";
import { PageHero } from "./PageHero";
import { RichText } from "./RichText";

type FaqItem = { q: string; a: string };

type Props = {
  locale: Locale;
  page: StaticKey;
  title: string;
  tab?: string;
  edit?: string;
  /** sign-in: the page to return to afterwards (already checked by safeNext) */
  next?: string;
  /** the specialists' form: its direction (?d=motor) and the first choice an extra button made (?need=) */
  direction?: string;
  need?: string;
};

export async function StaticPage({ locale, page, title, tab, edit, next, direction, need }: Props) {
  const crumbs = [{ name: "Citobazar", href: localizedPath(locale, { type: "home" }) }];
  if (page === "account") {
    // signed in: the profile is on top; saved listings and applications still come from this browser
    const account = await getAccount();
    // the firm and the choices its form offers come from two independent requests
    const [firm, directionOptions] = account
      ? await Promise.all([getMyCompany(locale), getProDirections()])
      : [null, {}];
    return (
      <>
        <PageHero crumbs={crumbs} title={title} />
        <div className="container static-page">
          {/* the header loads the visitor in the browser: sign-out and a new name here must reach it */}
          <MeSync accountId={account?.id ?? null} name={account?.name || null} />
          <AccountPanel account={account} locale={locale} />
          {account && <Chats initial={await myChats(locale)} />}
          {account && <Candidates initial={await myCandidates(locale)} />}
          {account && <MyAds locale={locale} />}
          {account && <SavedSearches initial={await mySearches()} />}
          {account && <Orders locale={locale} />}
          {account && (
            <>
              <ResumeForm
                initial={await getResume(locale)}
                cities={(await orFallback(getPopularLocations(locale, 50), []))
                  .filter((place): place is typeof place & { id: number } => typeof place.id === "number")
                  .sort((a, b) => a.name.localeCompare(b.name, locale))}
              />
              <CompanyForm
                initial={firm}
                directionOptions={directionOptions}
                taxonomy={await orFallback(getTaxonomy(locale), { sections: [] })}
                cities={(await orFallback(getPopularLocations(locale, 50), []))
                  .filter((place): place is typeof place & { id: number } => typeof place.id === "number")
                  .sort((a, b) => a.name.localeCompare(b.name, locale))}
              />
            </>
          )}
          <AccountTabs key={tab} initialTab={tab === "applied" ? "applied" : "saved"} />
        </div>
      </>
    );
  }
  if (page === "login") {
    if (await getAccount()) redirect(next ?? localizedPath(locale, { type: "static", key: "account" }));
    return <SignInPage locale={locale} next={next} />;
  }
  if (page === "specialists") return <SpecialistsPage locale={locale} direction={direction} need={need} />;
  if (page === "request") {
    const { sectors, cities } = await getApplicationOptions(locale);
    return (
      <div className="container static-page">
        <nav className="breadcrumbs">
          <Link href={crumbs[0].href}>{crumbs[0].name}</Link>
          <span aria-hidden>›</span>
          <span>{title}</span>
        </nav>
        <ApplicationSection options={{ sectors, cities }} asPage />
      </div>
    );
  }
  const t = await getTranslations("contactPage");
  const content = await getContent(page, locale);

  if (page === "faq") {
    const items = (content.data.items as FaqItem[] | undefined) ?? [];
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={jsonLd({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
          })}
        />
        <PageHero crumbs={crumbs} title={content.title} />
        <div className="container static-page">
          <div className="faq">
            {items.map((item, i) => (
              <details key={item.q} className="faq-item" open={i === 0}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (page === "publish") {
    // the board's own form; a company that wants us to post a job for them writes below it
    return (
      <>
        <PostPage locale={locale} title={content.title} editId={/^\d+$/.test(edit ?? "") ? Number(edit) : undefined} />
        <div className="container static-page static-page--narrow">
          <EmployerRequestForm options={await getEmployerRequestOptions(locale)} />
        </div>
      </>
    );
  }

  if (page === "contact") {
    const data = content.data as { email?: string; phone?: string; hours?: string };
    return (
      <>
        <PageHero crumbs={crumbs} title={content.title} />
        <div className="container static-page">
          <RichText text={content.body} />
          <div className="contact-cards">
            {data.email && (
              <a className="contact-card" href={`mailto:${data.email}`}>
                <Mail size={22} aria-hidden />
                <span>{t("email")}</span>
                <strong>{data.email}</strong>
              </a>
            )}
            {data.phone && (
              <a className="contact-card" href={`tel:${data.phone.replace(/\s/g, "")}`}>
                <Phone size={22} aria-hidden />
                <span>{t("phone")}</span>
                <strong>{data.phone}</strong>
              </a>
            )}
            {data.hours && (
              <div className="contact-card">
                <Clock size={22} aria-hidden />
                <span>{t("hours")}</span>
                <strong>{data.hours}</strong>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  // privacy
  return (
    <>
      <PageHero crumbs={crumbs} title={content.title} />
      <div className="container static-page static-page--narrow">
        <RichText text={content.body} />
      </div>
    </>
  );
}
