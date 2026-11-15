import type { MetadataRoute } from "next";

import { LOCALES } from "@/i18n/routing";
import { localizedPath } from "@/lib/routes";
import { SITE_URL } from "@/lib/seo";

/**
 * Crawlers that only collect text for model training: they take employers' listings and send no traffic back.
 * Search engines and assistants that answer with a link to us stay allowed (that brings candidates).
 */
const AI_TRAINING_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "anthropic-ai",
  "Google-Extended",
  "Applebot-Extended",
  "Meta-ExternalAgent",
  "FacebookBot",
  "Bytespider",
  "Amazonbot",
  "CCBot",
  "cohere-ai",
  "Diffbot",
  "omgili",
  "ImagesiftBot",
  "PanguBot",
  "Timpibot",
  "Webzio-Extended",
];

export default function robots(): MetadataRoute.Robots {
  const accounts = LOCALES.map((l) => localizedPath(l, { type: "static", key: "account" }));
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/admin", "/v1", "/go/", ...accounts] },
      { userAgent: AI_TRAINING_BOTS, disallow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
