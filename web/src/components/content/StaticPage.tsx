import { Clock, Mail, Phone } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { redirect } from "next/navigation";

import { AccountPage } from "@/components/account/AccountPage";
import { NewsletterPage } from "@/components/account/NewsletterPage";
import { SignInPage } from "@/components/account/SignInPage";
import { ApplicationSection } from "@/components/apply/ApplicationSection";
import { SpecialistsPage } from "@/components/specialists/SpecialistsPage";
import { PostPage } from "@/components/post/PostPage";
import type { Locale } from "@/i18n/routing";
import { getAccount } from "@/lib/account";
import { getContent, getPopularLocations, getTaxonomy, orFallback } from "@/lib/api";
import { getApplicationOptions, getEmployerRequestOptions } from "@/lib/application-options";
import type { NewsletterView } from "@/lib/newsletter";
import { localizedPath, signInMode, type StaticKey } from "@/lib/routes";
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
  /** the newsletter page: a letter's link, or the outcome after its button */
  newsletter?: NewsletterView;
};

export async function StaticPage({ locale, page, title, tab, edit, next, direction, need, newsletter }: Props) {
  const crumbs = [{ name: "Citobazar", href: localizedPath(locale, { type: "home" }) }];
  if (page === "account") return <AccountPage locale={locale} title={title} tab={tab} />;
  if (page === "login") {
    if (await getAccount()) redirect(next ?? localizedPath(locale, { type: "static", key: "account" }));
    return <SignInPage locale={locale} next={next} mode={signInMode(tab)} />;
  }
  if (page === "newsletter") {
    return <NewsletterPage locale={locale} title={title} view={newsletter ?? { type: "about" }} />;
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
