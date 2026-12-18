/**
 * Admin UI texts in 4 languages, one file per screen: messages/admin/<locale>/<namespace>.json.
 * uk is the reference (npm run check:messages compares the other languages with it).
 * Loaded by src/i18n/request.ts under the "admin" key; the public site never ships them.
 */
import { isAdminLocale, type Locale } from "@/i18n/routing";

import type applications from "./uk/applications.json";
import type campaigns from "./uk/campaigns.json";
import type common from "./uk/common.json";
import type dashboard from "./uk/dashboard.json";
import type requests from "./uk/requests.json";
import type emails from "./uk/emails.json";
import type errors from "./uk/errors.json";
import type letters from "./uk/letters.json";
import type links from "./uk/links.json";
import type listings from "./uk/listings.json";
import type login from "./uk/login.json";
import type moderation from "./uk/moderation.json";
import type orders from "./uk/orders.json";
import type people from "./uk/people.json";
import type postsMessages from "./uk/posts.json";
import type reportsMessages from "./uk/reports.json";
import type reviewsMessages from "./uk/reviews.json";
import type searchWords from "./uk/searchWords.json";
import type shell from "./uk/shell.json";
import type companiesMessages from "./uk/companies.json";
import type contentMessages from "./uk/content.json";
import type otherProfessions from "./uk/otherProfessions.json";
import type stopWords from "./uk/stopWords.json";
import type subscriptions from "./uk/subscriptions.json";
import type tariffs from "./uk/tariffs.json";
import type users from "./uk/users.json";

export const ADMIN_NAMESPACES = [
  "common",
  "shell",
  "login",
  "errors",
  "users",
  "listings",
  "moderation",
  "reports",
  "reviews",
  "orders",
  "posts",
  "applications",
  "requests",
  "dashboard",
  "links",
  "searchWords",
  "stopWords",
  "otherProfessions",
  "content",
  "letters",
  "emails",
  "campaigns",
  "people",
  "companies",
  "tariffs",
  "subscriptions",
] as const;

export type AdminMessages = {
  common: typeof common;
  shell: typeof shell;
  login: typeof login;
  errors: typeof errors;
  users: typeof users;
  listings: typeof listings;
  moderation: typeof moderation;
  reports: typeof reportsMessages;
  reviews: typeof reviewsMessages;
  orders: typeof orders;
  posts: typeof postsMessages;
  applications: typeof applications;
  requests: typeof requests;
  dashboard: typeof dashboard;
  links: typeof links;
  searchWords: typeof searchWords;
  stopWords: typeof stopWords;
  otherProfessions: typeof otherProfessions;
  content: typeof contentMessages;
  letters: typeof letters;
  emails: typeof emails;
  campaigns: typeof campaigns;
  companies: typeof companiesMessages;
  people: typeof people;
  tariffs: typeof tariffs;
  subscriptions: typeof subscriptions;
};

/** A site language the admin has no texts for (the site layout loads these too) gets the Spanish ones. */
export async function loadAdminMessages(siteLocale: Locale): Promise<AdminMessages> {
  const locale = isAdminLocale(siteLocale) ? siteLocale : "es";
  const entries = await Promise.all(
    ADMIN_NAMESPACES.map(async (ns) => [ns, (await import(`./${locale}/${ns}.json`)).default] as const),
  );
  return Object.fromEntries(entries) as AdminMessages;
}
