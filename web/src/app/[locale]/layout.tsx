import type { Metadata, Viewport } from "next";
import { Inter, Unbounded } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { type ReactNode, Suspense } from "react";

import { Analytics } from "@/components/Analytics";
import { BottomNav } from "@/components/BottomNav";
import { ContactWidget } from "@/components/ContactWidget";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { InstallApp } from "@/components/InstallApp";
import { MeProvider } from "@/components/MeProvider";
import { NavigationFeedback } from "@/components/NavigationFeedback";
import { PressFeedback } from "@/components/PressFeedback";
import { ThemeScript } from "@/components/ThemeScript";
import { routing } from "@/i18n/routing";
import { getContent } from "@/lib/api";
import { localizedPath } from "@/lib/routes";
import { SITE_URL } from "@/lib/seo";

import "../globals.css";

// client spec 2.0 §2: Inter for all text; Unbounded 500 stays for the logo and main headings, which the
// client asked to keep (next/font self-hosts both)
const inter = Inter({ subsets: ["latin", "cyrillic"], weight: ["400", "500", "600"], display: "swap", variable: "--font-sans" });
const unbounded = Unbounded({ subsets: ["latin", "cyrillic"], weight: "500", display: "swap", variable: "--font-display" });

type Props = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1e24" },
  ],
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "meta" });

  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("title"), template: `%s | ${t("siteName")}` },
    description: t("description"),
    openGraph: { siteName: t("siteName"), locale, type: "website" },
    // "add to home screen": the site then opens like an app, in its own window
    manifest: `/manifest/${locale}.webmanifest`,
    appleWebApp: { capable: true, title: t("siteName"), statusBarStyle: "default" },
    icons: {
      icon: [
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: "/apple-touch-icon.png",
    },
    // proving the site belongs to us in Search Console / Bing Webmaster (empty = tag not rendered)
    verification: {
      ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
        ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
        : {}),
      ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
        ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } }
        : {}),
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // the browser gets the site texts only, not the admin ones
  const { admin: _admin, ...messages } = await getMessages();
  // messengers for the floating "write to a manager" button; the contact page data is the single source
  const contact = await getContent("contact", locale)
    .then((c) => c.data as { whatsapp?: string; viber?: string; hours?: string })
    .catch(() => ({}) as Record<string, undefined>);

  return (
    // browser extensions (LanguageTool, Grammarly, translators) add attributes to <html> before React loads
    <html lang={locale} className={`${inter.variable} ${unbounded.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>
        <NextIntlClientProvider messages={messages}>
          {/* the visitor's own state is loaded in the browser: this HTML is the same for everybody */}
          <MeProvider>
            <Header />
            <main>{children}</main>
            <Footer />
            <BottomNav />
            <ContactWidget
              whatsapp={contact.whatsapp}
              viber={contact.viber}
              hours={contact.hours}
              requestHref={localizedPath(locale, { type: "static", key: "request" })}
            />
            <InstallApp />
            <Analytics />
            <Suspense fallback={null}>
              <PressFeedback />
              <NavigationFeedback />
            </Suspense>
          </MeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
