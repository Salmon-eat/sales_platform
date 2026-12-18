import type { ProChoice } from "./pro-directions";
// Mirrors api/app/schemas.

import type { Locale } from "@/i18n/routing";

export type UserRole = "user" | "moderator" | "manager" | "admin";

export type User = {
  id: number;
  email: string | null;
  name: string | null;
  avatar: string | null;
  lang: string;
  role: UserRole;
};

export type AdminUser = {
  id: number;
  email: string | null;
  name: string | null;
  avatar: string | null;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  active_sessions: number;
};

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
};

export type Localized = Record<Lang, string>;

// ---------- public taxonomy / locations (one language) ----------

/** `name`: the bare name where it differs in use from the label (a language: "Іспанська" / "Іспанською"). */
export type AttributeOption = { value: string; label: string; name?: string };

/** A field of a category or a tag of a whole section, already in the page language. */
export type AttributeDef = {
  key: string;
  type: "bool" | "enum" | "multi_enum" | "int_range" | "int" | "text";
  label: string;
  /** a number's unit: km, CV */
  unit: string | null;
  options: AttributeOption[];
  filterable: boolean;
  facet_order: number;
  required: boolean;
  seo_indexable: boolean;
  defined_on: number | null;
};

export type CategoryNode = {
  id: number;
  slug: string;
  slugs: Localized;
  name: string;
  icon: string | null;
  synonyms: string[];
  /** every name and synonym in every language, learned slang too: the quick filter of a page's kinds */
  search_words?: string[];
  attributes?: AttributeDef[];
  /** attribute keys an ad here must fill (section tags included); may be missing from an older API */
  required?: string[];
  /** "Other": the ad names its own trade in other_profession */
  asks_name?: boolean;
  /** false: a retired kind, still holding its old ads but offered nowhere for new ones */
  open_for_posts?: boolean;
  /** the section's fields an ad here carries; null or missing: all of them (spare parts take few) */
  section_fields?: string[] | null;
  children: CategoryNode[];
};

export type Taxonomy = {
  sections: {
    key: string;
    slug: string;
    slugs: Localized;
    name: string;
    is_enabled: boolean;
    /** listings: vacancies and ads; services: permanent agency services (catalog + service pages) */
    kind: "listings" | "services";
    attributes?: AttributeDef[];
    categories: CategoryNode[];
  }[];
};

export type LocationRef = { level: string; slug: string; name: string; id?: number | null };

/** A place with active ads ("where" menu), and how many. */
export type PlaceCount = LocationRef & { count: number; province?: string | null };
export type PlacesWithAds = { provinces: PlaceCount[]; towns: PlaceCount[]; villages: PlaceCount[]; spain_wide: number };

/** Option lists for an employer's request for staff, prepared on the server. */
export type EmployerRequestOptions = {
  professions: { id: number; name: string }[];
  provinces: { id: number; name: string }[];
};

/** Option lists for the application form, prepared on the server. */
export type ApplicationOptions = {
  sectors: { id: number; name: string }[];
  cities: { slug: string; name: string }[];
};

// ---------- listings ----------

export type Lang = Locale;
export type ListingStatus = "draft" | "pending" | "active" | "paused" | "expired" | "closed" | "rejected";
export type SalaryPeriod = "hour" | "day" | "week" | "month";
/** a vacancy's pay period: a driver can be paid per trip; a price or a wish in a CV cannot */
export type PayPeriod = SalaryPeriod | "trip";
export type SalaryBasis = "gross" | "net";
export type Contract = "indefinido" | "temporal" | "fijo_discontinuo";
export type ListingAction = "publish" | "pause" | "resume" | "close" | "extend";

export type LocationBrief = { id: number; level: string; slug: string; name: string; parent_name: string | null };

export type ListingCategoryRef = { key: string; slug: string; name: string; icon: string | null };

export type ListingCard = {
  id: number;
  slug: string;
  /** without the language prefix: {section}/{offer word}/{slug}-{id} */
  path: string;
  lang: Lang;
  is_translated: boolean;
  title: string;
  section_key: string;
  category: ListingCategoryRef;
  sector: ListingCategoryRef | null;
  /** ads are compared side by side only within one group (the API's rule: kind, for parts also the part kind) */
  compare_group: string;
  location: LocationBrief | null;
  location_scope: "local" | "spain_wide";
  salary_min: number | null;
  salary_max: number | null;
  salary_period: PayPeriod | null;
  salary_basis: SalaryBasis | null;
  /** everything outside jobs: the price shown on the card */
  price?: number | null;
  price_period?: SalaryPeriod | null;
  price_kind?: "fixed" | "negotiable" | "free" | "from";
  /** euros per m² of a sale price with an area; null otherwise */
  price_per_m2?: number | null;
  /** path of the first photo, e.g. /media/2026/09/ab12.jpg */
  photo?: string | null;
  /** still on offer; false only in histories (paused, expired, sold) */
  active?: boolean;
  /** paid placement: first in its section and in the search, with a "top" mark */
  promoted?: boolean;
  /** paid colour in the lists */
  highlighted?: boolean;
  housing: boolean;
  no_language: boolean;
  no_experience: boolean;
  /** "private" = posted by a person about their own thing */
  source: "agency" | "partner" | "employer" | "private";
  /** null for agency listings */
  employer_name: string | null;
  /** sold by a business, not a private person */
  professional: boolean;
  is_urgent: boolean;
  is_pinned: boolean;
  published_at: string | null;
  schedule: string[];
  contract: string | null;
  vacancies: number | null;
  /** features from the listing's attributes, already in the page language */
  tags: CardTag[];
};

export type CardTag = {
  key: string;
  label: string;
  kind: "lang" | "doc" | "ok" | "perk" | "info";
  /** the raw value of a number or one-choice attribute ("3", "4+"), for cards that word it themselves */
  value?: string | null;
};

export type ListingStats = { total: number; today: number };

// ---------- search ----------

export type FacetValue = { value: string; count: number; label: string | null };
export type FacetGroup = {
  key: string;
  tier: 2 | 3;
  label: string | null;
  type: "bool" | "multi" | "single" | "range";
  values: FacetValue[];
  /** range only ("price", "a.year", "a.km"): the unit, what the ads span, the chosen ends */
  unit: string | null;
  min: number | null;
  max: number | null;
  chosen_from: number | null;
  chosen_to: number | null;
};
export type CategoryFacet = {
  id: number;
  slug: string;
  key: string;
  name: string;
  count: number;
  selected: boolean;
};
export type PlaceFacet = { slug: string; name: string; count: number; selected: boolean };
export type SelectedCategory = {
  id: number;
  key: string;
  slug: string;
  slugs: Localized;
  name: string;
  parent: SelectedCategory | null;
};
export type SelectedPlace = { slug: string; level: string; name: string; parent_slug: string | null; parent_name: string | null };
export type Relaxation = {
  kind: "attributes" | "radius" | "province" | "spain";
  count: number;
  query: string;
  location: string | null;
  label_value: string | null;
};

/** What was searched instead of what was typed: [["ноутбукк", "ноутбук"]] (a typo of "ноутбук", laptop) */
export type Correction = [string, string];

export type SearchResponse = {
  items: (ListingCard & { distance_km: number | null })[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
  canonical_query: string;
  /** "new", "old", "relevance", "salary", "price_asc|desc" or "<number attribute>_asc|desc" */
  sort: string;
  category: SelectedCategory | null;
  location: SelectedPlace | null;
  categories: CategoryFacet[];
  /** every kind of the section by its Spanish slug, counted on any of its pages (may be missing from an
   * older API) */
  category_counts?: Record<string, number>;
  places: PlaceFacet[];
  spain_wide: number;
  facets: FacetGroup[];
  understood: {
    category: SelectedCategory | null;
    location: SelectedPlace | null;
    rest_q: string;
    complete: boolean;
    section_slug: string | null;
  } | null;
  relaxations: Relaxation[];
  fuzzy: boolean;
  /** words repaired against the site's own vocabulary */
  corrected?: Correction[];
  /** nothing carries the typed words: these ads come from the category those words belong to */
  close_enough?: { category: string; section_slug: string | null; category_slug: string | null } | null;
  /** "near me" only: the page's ads on the map */
  pins?: { id: number; lat: number; lon: number }[] | null;
};

// ---------- public pages ----------

export type NamedSlug = { key: string; slug: string; name: string };
export type PlaceRef = { slug: string; level: string; name: string; parent_slug: string | null; parent_name: string | null };

export type ResolveOut = {
  /** services: agency services catalog (sector = chosen sector); service: one service (profession = the service) */
  type: "list" | "listing" | "services" | "service" | "redirect" | "not_found";
  redirect: string | null;
  section: NamedSlug | null;
  sector: NamedSlug | null;
  profession: NamedSlug | null;
  feature: "housing" | null;
  location: PlaceRef | null;
  listing_id: number | null;
  listing_state: "active" | "closed" | "closed_noindex" | "gone" | null;
  alternates: Partial<Record<Lang, string>>;
  /** the same page in every language, for the language switcher; alternates is the hreflang subset */
  paths?: Partial<Record<Lang, string>>;
  tier: string | null;
  indexable: boolean;
  count: number | null;
  title_override: string | null;
  description_override: string | null;
};

/** One section as the home page shows it: name, how many live ads, a few category names. */
export type HomeSection = {
  key: string;
  slug: string;
  name: string;
  count: number;
  categories: { slug: string; name: string }[];
};

export type Home = {
  totals: { listings: number; today: number; sections: number };
  sections: HomeSection[];
  fresh: ListingCard[];
  /** the newest ads of sections flagged home_strip (Motor, Inmobiliaria); may be missing from an older API */
  strips?: HomeStrip[];
  /** paid TOP ads in random order; may be missing from an older API */
  top?: ListingCard[];
  /** firms in the catalogue's order; may be missing from an older API */
  companies?: CompanyCard[];
};

export type HomeStrip = { key: string; slug: string; name: string; listings: ListingCard[] };

export type ListingPhoto = { path: string; thumb: string; width: number; height: number };

/** A firm in the directory. */
export type CompanyCard = {
  id: number;
  slug: string;
  name: string;
  about: string;
  lang: Lang;
  city_name: string | null;
  categories: string[];
  logo: string | null;
  is_verified: boolean;
  rating: number | null;
  reviews_count: number;
  listings_count: number;
};

export type CompanyPageData = CompanyCard & {
  owner_id: number;
  address: string | null;
  hours: string | null;
  site: string | null;
  created_at: string;
  reviews: SellerReview[];
  listings: ListingCard[];
};

export type MyCompany = CompanyPageData & {
  status: "draft" | "pending" | "active" | "rejected" | "hidden";
  reject_reason: string | null;
  reject_note: string | null;
  category_ids: number[];
  city_id: number | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  /** what the firm wants Citobazar for: direction -> needs (lib/pro-directions) */
  directions: ProChoice;
  contact_name: string | null;
  updated_at: string;
};

export type CompanyContact = {
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
};

/** Who is behind an ad a person posted themselves. */
export type SellerBrief = { id: number; name: string; rating: number | null; reviews_count: number };

export type SellerReview = {
  id: number;
  rating: number;
  text: string;
  reply: string | null;
  replied_at: string | null;
  author_name: string;
  seller_name: string;
  listing_id: number | null;
  created_at: string;
};

export type SellerPageData = {
  id: number;
  name: string;
  since: string;
  rating: number | null;
  reviews_count: number;
  reviews: SellerReview[];
  listings: ListingCard[];
};

/** An ad of the signed-in visitor, in their own area. */
export type MyListingStatus = "draft" | "pending" | "active" | "paused" | "expired" | "closed" | "rejected";

export type MyListing = {
  id: number;
  status: MyListingStatus;
  title: string;
  lang: Lang;
  /** address on the site; only once it is published */
  path: string | null;
  photo: string | null;
  price: number | null;
  price_period: SalaryPeriod | null;
  price_kind: "fixed" | "negotiable" | "free" | "from";
  category_name: string;
  location_name: string | null;
  published_at: string | null;
  expires_at: string | null;
  reject_reason: string | null;
  reject_note: string | null;
  photos_count: number;
  updated_at: string;
};

/** How one of my ads did over the last days (views and contacts from the site's own analytics). */
export type AdStatsData = {
  days: 7 | 30 | 90;
  views: number;
  visitors: number;
  contacts: number;
  applications: number;
  favorites: number;
  by_day: { day: string; views: number }[];
};

/** One ad in a comparison: its card and its characteristics in words. */
export type CompareItem = { card: ListingCard; attributes: ListingDetail["attributes"] };

export type MyListingDetail = MyListing & {
  other_profession?: string | null;
  category_id: number;
  location_id: number | null;
  location_slug?: string | null;
  /** only a pin the author put on the map */
  pin?: { lat: number; lon: number } | null;
  description: string;
  attributes: Record<string, unknown>;
  contact: Record<string, string>;
  photos: (ListingPhoto & { id: number })[];
};

export type MyLimits = { open: number; max_listings: number; max_photos: number; days: number };

/** An article in the blog. */
export type BlogPost = {
  id: number;
  slug: string;
  lang: Lang;
  title: string;
  excerpt: string;
  cover: string | null;
  status: "draft" | "published";
  published_at: string | null;
  updated_at: string;
};

export type BlogPostFull = BlogPost & { body: string };

/** A search somebody asked to be told about. */
export type SavedSearch = {
  id: number;
  title: string;
  lang: Lang;
  section_key: string | null;
  category_slug: string | null;
  location_slug: string | null;
  params: Record<string, string>;
  notify: boolean;
  frequency: SearchFrequency;
  created_at: string;
  last_notified_at: string | null;
};

/** How often a saved search may write: as soon as there is something new, daily or weekly. */
export const SEARCH_FREQUENCIES = ["instant", "daily", "weekly"] as const;
export type SearchFrequency = (typeof SEARCH_FREQUENCIES)[number];

/** Paid extras: raising an ad, colouring it, putting it on top. */
/** A paid extra for an ad or a firm; the team sets the list and prices in the admin. */
export type Product = {
  key: string;
  /** in the visitor's language, from the API */
  name: string;
  /** in cents, so nothing is ever a float */
  amount: number;
  currency: string;
  days: number;
  target: "listing" | "company";
};

export type ServicePrices = { products: Product[]; card_payments: boolean };

export type Order = {
  id: number;
  product: string;
  days: number;
  amount: number;
  currency: string;
  status: "new" | "paid" | "failed" | "refunded" | "cancelled";
  listing_id: number | null;
  company_id: number | null;
  created_at: string;
  paid_at: string | null;
};

export type LanguageLevel = "a1" | "a2" | "b1" | "b2" | "c1" | "native";
export type Licence = "b" | "c" | "ce" | "d" | "code95" | "adr" | "forklift" | "crane";

/** The candidate's CV, filled in once and sent with one press. */
export type Resume = {
  id: number;
  title: string;
  about: string;
  city_id: number | null;
  city_name: string | null;
  relocate: boolean;
  experience_years: number | null;
  /** spoken languages (lib/spoken-languages), not only the site ones */
  languages: Partial<Record<string, LanguageLevel>>;
  licences: Licence[];
  has_car: boolean;
  work_permit: boolean;
  schedule: string[];
  salary_min: number | null;
  salary_period: SalaryPeriod | null;
  is_public: boolean;
  file_name: string | null;
  file_size: number | null;
  updated_at: string;
};

export type ResumeInput = Omit<Resume, "id" | "city_name" | "file_name" | "file_size" | "updated_at">;

/** Somebody who answered one of my vacancies. */
export type Candidate = {
  id: number;
  listing_id: number | null;
  listing_title: string;
  name: string;
  phone: string | null;
  status: ApplicationStatus;
  lang: string;
  comment: string | null;
  answers: { question: string; answer: string }[];
  has_cv: boolean;
  headline: string | null;
  experience_years: number | null;
  licences: string[];
  languages: Record<string, string>;
  notes: { text: string; author: string | null; created_at: string }[];
  created_at: string;
};

/** The seller's contacts, asked for one ad at a time (never part of the page itself). */
export type SellerContact = {
  name: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  can_chat: boolean;
};

/** One line in a buyer↔seller conversation (the orange window with the managers is ChatMessage). */
/** viewing: a proposed date and time; quote: the work described (api: app.models.contact_request) */
export type RequestKind = "viewing" | "quote";
export type RequestStatus =
  | "proposed"
  | "countered"
  | "confirmed"
  | "submitted"
  | "answered"
  | "declined"
  | "withdrawn"
  | "expired";
export type RequestStep = "confirm" | "counter" | "decline" | "answer" | "withdraw";
/** where the ad's request goes: its author in the chat, or the managers for an ad the team posted */
export type RequestAction = { kind: RequestKind; route: "direct" | "agency" };

export type RequestPhoto = { id: number; width: number; height: number };

/** What was asked; the chat adds where it stands and what I may do now. */
export type ManagersRequest = {
  id: number;
  kind: RequestKind;
  proposed_at: string | null;
  description: string | null;
  location: string | null;
  photos: RequestPhoto[];
};

export type ContactRequest = ManagersRequest & {
  status: RequestStatus;
  version: number;
  actions: RequestStep[];
};

/** A request step, as a line in the chat. */
export type RequestEvent = {
  request_id: number;
  action: "create" | RequestStep;
  proposed_at: string | null;
};

export type DirectMessage = {
  id: number;
  mine: boolean;
  text: string;
  created_at: string;
  read_at: string | null;
  type: "text" | "request_event";
  event: RequestEvent | null;
};

export type Chat = {
  id: number;
  listing_id: number;
  listing_title: string;
  listing_path: string | null;
  listing_photo: string | null;
  other_name: string;
  /** true when I am the one who posted the ad */
  selling: boolean;
  last_text: string;
  last_at: string;
  unread: number;
  last_event: RequestEvent | null;
};

export type ChatDetail = Chat & {
  /** I blocked the other side; only I can lift it */
  i_blocked: boolean;
  /** false while either side has blocked the other */
  can_write: boolean;
  messages: DirectMessage[];
  requests: ContactRequest[];
};

/** why a chat message is reported (api: app.models.chat.MESSAGE_REPORT_REASONS) */
export type MessageReportReason = "spam" | "fraud" | "offensive" | "other";

export type ListingQuestionSetting = { key: string; text?: Partial<Record<Lang, string>> };

/** A ready-made question the manager can tick, in the admin language. */
export type QuestionPreset = { key: string; text: string };

/** A question on the job page, in the visitor's language. */
export type ListingQuestion = { key: string; text: string; options: { value: string; label: string }[] };

/** apply: the application form (a vacancy the agency handles); contact: the seller's contacts */
export type VisitorAction = "apply" | "contact";
/** a way to reach whoever is behind an ad; "agency" = the site's own contact page */
export type ContactWay = "phone" | "whatsapp" | "email" | "chat" | "agency";

export type ListingDetail = ListingCard & {
  action: VisitorAction;
  /** only the ways the ad really has: the page never shows a button that leads nowhere */
  contact_ways: ContactWay[];
  /** the viewing or quote this ad takes, and who answers it; null when it takes none */
  request_action: RequestAction | null;
  /** optional questions to the candidate, answered in the application form */
  questions: ListingQuestion[];
  /** the employer asks for a CV: the application form needs the file */
  cv_required: boolean;
  description: string;
  photos: ListingPhoto[];
  seller?: SellerBrief | null;
  requirements: string | null;
  conditions: string | null;
  original_lang: Lang;
  translations: Lang[];
  schedule: string[];
  contract: string | null;
  salary_monthly_min: number | null;
  vacancies: number | null;
  start_date: string | null;
  duration_months: number | null;
  /** group "tags": section tags (for students, documents...); "category": profession attributes */
  attributes: { key: string; label: string; values: string[]; group: "tags" | "category" }[];
  expires_at: string | null;
  closed_at: string | null;
  state: "active" | "closed" | "closed_noindex" | "gone";
  section_slug: string;
  section_name: string;
  category_path: NamedSlug[];
  location_detail: LocationBrief | null;
  province: PlaceRef | null;
  lat: number | null;
  lon: number | null;
  similar: ListingCard[];
};

export type ContentBlock = { key: string; lang: string; title: string; body: string; data: Record<string, unknown>; updated_at: string };

export type SitemapPage = { items: { path: string; lastmod: string | null; alternates: Partial<Record<Lang, string>> }[]; page: number; pages: number };

export type SuggestProfession ={ slug: string; key: string; section_key: string; name: string; count: number };
export type SuggestPlace = { slug: string; level: string; name: string; parent_name: string | null; count: number };
/** A word the site can finish for somebody who is still typing, and where it belongs. */
export type SuggestWord = {
  text: string;
  category: string;
  section: string;
  section_slug: string;
  category_slug: string;
  count: number;
};
export type SuggestResponse = {
  professions: SuggestProfession[];
  places: SuggestPlace[];
  words: SuggestWord[];
  combos: { category: SuggestProfession; place: SuggestPlace; count: number }[];
};

export type ListingTranslation = {
  lang: Lang;
  title: string;
  description: string;
  requirements: string | null;
  conditions: string | null;
  slug: string;
  is_machine: boolean;
};

export type AdminListingItem = {
  id: number;
  status: ListingStatus;
  title: string;
  langs: Lang[];
  original_lang: Lang;
  category_name: string;
  sector_name: string | null;
  location: LocationBrief | null;
  location_scope: "local" | "spain_wide";
  salary_min: number | null;
  salary_max: number | null;
  salary_period: PayPeriod | null;
  salary_basis: SalaryBasis | null;
  is_pinned: boolean;
  published_at: string | null;
  expires_at: string | null;
  created_by_email: string | null;
  updated_at: string;
  can_edit: boolean;
};

export type AdminListingDetail = {
  other_profession?: string | null;
  id: number;
  status: ListingStatus;
  section_id: number;
  category_id: number;
  location_scope: "local" | "spain_wide";
  location: LocationBrief | null;
  point: { lat: number; lon: number } | null;
  /** pin: the author's published place; town: a copy of the town's point; unknown: older, never shown */
  point_source: "pin" | "town" | "unknown";
  original_lang: Lang;
  salary_min: number | null;
  salary_max: number | null;
  salary_period: PayPeriod | null;
  salary_basis: SalaryBasis | null;
  salary_monthly_min: number | null;
  housing: boolean;
  no_language: boolean;
  no_experience: boolean;
  schedule: string[];
  contract: string | null;
  vacancies: number | null;
  start_date: string | null;
  is_urgent: boolean;
  duration_months: number | null;
  attributes: Record<string, unknown>;
  contact: { name?: string; phone?: string; whatsapp?: string; email?: string };
  /** optional questions to the candidate: a ready-made one by key, or an own one with its text per language */
  questions: ListingQuestionSetting[];
  cv_required: boolean;
  source: "agency" | "partner" | "employer";
  employer_name: string | null;
  is_pinned: boolean;
  published_at: string | null;
  expires_at: string | null;
  closed_at: string | null;
  created_by_email: string | null;
  created_at: string;
  updated_at: string;
  translations: ListingTranslation[];
  can_edit: boolean;
};

/** A signed-in visitor (not the team: their area is /admin). */
export type Account = {
  id: number;
  email: string | null;
  name: string | null;
  phone: string | null;
  avatar: string | null;
  lang: string;
  role: string;
  created_at: string;
  /** how the person agreed to hear about waiting messages */
  notify_email?: boolean;
  /** the newsletter: off, asked (the confirming letter went out) or on */
  marketing?: "off" | "on";
};

export type ApplicationStatus = "new" | "in_progress" | "done" | "rejected";

export type AdminApplication = {
  id: number;
  name: string;
  /** null: a site chat message without a phone (reply in the chat) */
  phone: string | null;
  messenger: "phone" | "whatsapp" | "viber";
  status: ApplicationStatus;
  lang: string;
  source: string;
  category_name: string | null;
  location_name: string | null;
  /** the job the candidate responded to */
  listing: AppliedListing | null;
  in_spain: boolean | null;
  comment: string | null;
  notes_count: number;
  created_at: string;
  updated_at: string;
  /** new/in progress without changes for 48 h */
  stale: boolean;
  /** site chat messages staff has not read yet */
  unread: number;
  /** the candidate attached a CV */
  has_cv: boolean;
  /** an application, or a viewing/quote request to an ad the team posted */
  kind: "application" | RequestKind;
};

export type StaffMember = { id: number; name: string | null; email: string | null };

/** A direction of requests to the Citobazar team (the client's spec, 2026-12-18): API app/core/request_directions. */
export type DirectionKey = "drivers" | "staff" | "realty" | "motor" | "legal" | "services";

/** The steps of a request to the team, in the order the team usually takes them. */
export const SERVICE_REQUEST_STATUSES = [
  "new",
  "in_review",
  "needs_info",
  "contacted",
  "in_progress",
  "proposal_sent",
  "accepted",
  "done",
  "cancelled",
  "rejected",
] as const;
export type ServiceRequestStatus = (typeof SERVICE_REQUEST_STATUSES)[number];

/** A field of a direction's form, as the API describes it (GET /v1/request-directions). */
export type RequestField = {
  key: string;
  type: "text" | "number" | "choice" | "date" | "url";
  required: boolean;
  options: string[];
  min: number | null;
  max: number;
};

/** A direction taking requests now: the page whose right column carries its block, and its form. */
export type RequestDirection = {
  key: DirectionKey;
  page: string;
  company: "required" | "optional" | "none";
  /** values of the first field the block's extra buttons open the form with */
  shortcuts: string[];
  fields: RequestField[];
};

/** A request to the team, as the team works on it: a company's request for staff (the PRO page's form)
 * or a direction's form with its answers. */
export type AdminServiceRequest = {
  id: number;
  direction: DirectionKey;
  /** empty for a private person */
  company: string | null;
  contact_name: string;
  phone: string;
  email: string | null;
  messenger: "phone" | "whatsapp" | "viber";
  province: string | null;
  /** what the direction's form asked, by field key */
  answers: Record<string, string | number>;
  /** a company's request for staff; empty on other directions and on requests sent before the form asked */
  category_id: number | null;
  profession: string | null;
  headcount: number | null;
  salary_amount: number | null;
  salary_period: SalaryPeriod | null;
  contract: Contract | null;
  /** YYYY-MM-DD */
  start_on: string | null;
  requirements: string;
  text: string;
  lang: string;
  status: ServiceRequestStatus;
  assignee: StaffMember | null;
  /** YYYY-MM-DD */
  next_action_on: string | null;
  staff_note: string | null;
  /** euros, when the service has a price */
  agreed_amount: number | null;
  outcome: string | null;
  consent_at: string;
  consent_version: string;
  created_at: string;
  updated_at: string;
  /** still open and the next step is due today or earlier */
  due: boolean;
  /** the team has not been told by email yet, and should have been */
  notice_failed: boolean;
};

/** Whether a direction takes requests now, as the admin switches it. */
export type AdminRequestDirection = { key: DirectionKey; page: string; is_enabled: boolean };

export type ChatMessage = { id: number; author: "visitor" | "staff"; text: string; created_at: string };

export type AdminChatMessage = {
  id: number;
  author: "visitor" | "staff";
  /** the team member who answered */
  author_name: string | null;
  text: string;
  created_at: string;
};

export type AppliedListing = {
  id: number;
  title: string;
  status: ListingStatus;
  location_name: string | null;
};

export type Traffic = {
  visitors: number;
  sessions: number;
  pageviews: number;
  avg_session_sec: number;
  bounces: number;
  viewed_job: number;
  opened: number;
  sent: number;
};

type Counted<K extends string> = Record<K, string> & { count: number };

export type DashboardListing = {
  id: number;
  status: ListingStatus;
  title: string | null;
  views: number;
  applications: number;
  no_salary: boolean;
};

export type AdminDashboard = {
  days: 1 | 7 | 30 | 90;
  start: string;
  end: string;
  traffic: Traffic;
  traffic_prev: Traffic;
  daily: { day: string; visitors: number; applications: number }[];
  sources: { source: string; visitors: number; applications: number }[];
  campaigns: {
    id: number;
    code: string;
    name: string;
    channel: string;
    cost: string | null;
    is_active: boolean;
    clicks: number;
    visitors: number;
    applications: number;
  }[];
  devices: { key: string; visitors: number }[];
  langs: { key: string; visitors: number }[];
  landing: { path: string; sessions: number }[];
  exits: { path: string; sessions: number }[];
  top_listings: DashboardListing[];
  unanswered_listings: DashboardListing[];
  searches: Counted<"q">[];
  misses: { q: string; lang: string; hits: number }[];
  work: {
    new: number;
    in_progress: number;
    stale: number;
    period: number;
    period_prev: number;
    responses: number;
    callbacks: number;
    done: number;
    rejected: number;
  };
  stale: { id: number; name: string; status: ApplicationStatus; updated_at: string }[];
  by_category: Counted<"name">[];
  by_city: Counted<"name">[];
  listings: {
    active: number;
    active_no_salary: number;
    expiring: number;
    drafts: number;
    active_no_uk: number;
    active_no_ru: number;
  };
};

export type LinkChannel =
  | "blogger"
  | "instagram"
  | "tiktok"
  | "facebook"
  | "youtube"
  | "google"
  | "partner"
  | "other";

export type TrackedLink = {
  id: number;
  code: string;
  name: string;
  channel: LinkChannel;
  target_path: string;
  cost: string | null;
  notes: string | null;
  /** false: closed, shown in the history tab */
  is_active: boolean;
  closed_at: string | null;
  created_at: string;
  clicks: number;
  visitors: number;
  applications: number;
  last_click_at: string | null;
};

export type AdminApplicationDetail =AdminApplication & {
  utm: Record<string, string>;
  /** other applications from the same phone */
  history: AdminApplication[];
  notes: { id: number; text: string; created_at: string }[];
  /** the conversation in the site chat (the orange window) */
  messages: AdminChatMessage[];
  /** answers to the listing's questions, in the admin language */
  answers: { question: string; answer: string }[];
  /** the candidate's CV */
  files: { id: number; filename: string; size: number; created_at: string }[];
  consent_at: string;
  consent_version: string;
  /** personal data erased (GDPR) */
  anonymized_at: string | null;
  /** applications of this person (same phone), this one included */
  person_applications: number;
  /** what a viewing or quote request asks */
  request: ManagersRequest | null;
};

export type AdminStats = {
  sections: number;
  categories: number;
  attributes: number;
  comunidades: number;
  provincias: number;
  municipios: number;
  localidades: number;
  applications_new: number;
  listings_active: number;
};

export type AdminAttribute = {
  id: number;
  key: string;
  type: "bool" | "enum" | "multi_enum" | "int_range" | "int" | "text";
  label: Localized;
  unit: Localized | null;
  options: { value: string; label: Localized }[];
  filterable: boolean;
  facet_order: number;
  required: boolean;
  seo_indexable: boolean;
};

export type AdminCategory = {
  id: number;
  parent_id: number | null;
  slug: Localized;
  name: Localized;
  synonyms: Partial<Record<keyof Localized, string[]>>;
  icon: string | null;
  sort: number;
  is_enabled: boolean;
  /** "Other": the ad names its own trade */
  asks_name?: boolean;
  open_for_posts?: boolean;
  /** a salary may be per trip in this kind (drivers, couriers; not their dispatchers) */
  pays_per_trip?: boolean;
  attributes: AdminAttribute[];
  children: AdminCategory[];
};

export type AdminSection = {
  id: number;
  key: string;
  slug: Localized;
  name: Localized;
  is_enabled: boolean;
  kind: "listings" | "services";
  sort: number;
  /** listing tags of the whole section (for students, documents, languages...) */
  attributes: AdminAttribute[];
  categories: AdminCategory[];
};

export type LocationLevel = "comunidad" | "provincia" | "municipio" | "localidad";

export type AdminLocation = {
  id: number;
  level: LocationLevel;
  slug: string;
  ine_code: string;
  names: Partial<Localized> & { es: string };
  aliases: string[];
  population: number | null;
  lat: number | null;
  lon: number | null;
  parent_name: string | null;
};
