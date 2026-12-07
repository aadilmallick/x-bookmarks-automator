/**
 * Site-level SEO constants and the structured data built from them.
 *
 * One module so the title in `<title>`, the canonical URL, the sitemap entry, the
 * `Organization` node and the OG image caption cannot drift apart. Everything
 * returns plain objects so it is unit-testable without a Next runtime; the route
 * files (`robots.ts`, `sitemap.ts`, `llms.txt/route.ts`) are three-line adapters.
 */

import type { MetadataRoute } from "next";
import { contactEmail, optionalEnv } from "@/lib/env";

export const SITE_NAME = "MarkVault";
export const SITE_TAGLINE = "Your X bookmarks, finally usable";

/**
 * Category and job-to-be-done phrases, not brand slogans: how someone with 4,000
 * saved posts describes the thing they are looking for. Google treats keywords as
 * a weak signal, but Bing and several assistants still read them, and keeping the
 * list here documents the positioning the copy is written against.
 */
export const SITE_KEYWORDS = [
  "X bookmarks manager",
  "Twitter bookmark manager",
  "export X bookmarks",
  "export Twitter bookmarks",
  "archive tweets",
  "bookmark organizer",
  "AI bookmark tagging",
  "save tweets before they are deleted",
  "bookmark search",
  "Markdown export bookmarks",
];

/**
 * Used in `<meta name="description">`, the OG card and the JSON-LD `description`
 * from one place. Written for a person deciding whether to click, and it leads
 * with the category words buyers actually type ("bookmark manager for X") rather
 * than the product's own metaphor.
 */
export const SITE_DESCRIPTION =
  "MarkVault is a private bookmark manager for X (Twitter). Connect several accounts, file saves with AI triage, keep the media after the post is deleted, and export everything as Markdown, JSON or CSV.";

/**
 * Short, honest claims per feature. Used by the `SoftwareApplication` schema and
 * `llms.txt`; every line restates something the product does in the UI.
 */
export const SITE_FEATURES = [
  "Multi-account X bookmark sync into one vault",
  "AI triage: folder matching, summaries, 2-4 tags and an Eisenhower quadrant per save",
  "Media archiving so a saved post keeps its images and video thumbnails after deletion",
  "Folders, tags, full-text search and keyboard shortcuts",
  "Markdown, JSON and CSV export of the whole vault",
  "AES-256-GCM encrypted X tokens, never exposed to the browser",
];

/**
 * The public origin, for canonicals, the sitemap and JSON-LD `@id`s.
 *
 * Deliberately not `appUrl()`: that throws in production when the variable is
 * missing, which is right for OAuth redirects and Stripe return URLs but wrong for
 * metadata — `sitemap.ts` and `robots.ts` are evaluated during `next build`, and a
 * build should not fail over a canonical tag. The fallback is the deployment that
 * exists today; changing it is one variable (`NEXT_PUBLIC_APP_URL`).
 */
export const FALLBACK_SITE_URL = "https://x-bookmarks-automator.vercel.app";

export function siteUrl(): string {
  const raw = optionalEnv("NEXT_PUBLIC_APP_URL") ?? FALLBACK_SITE_URL;
  return raw.replace(/\/+$/, "");
}

/**
 * Pages that are worth indexing. Deliberately short: the app is a product site
 * plus two legal documents, and a sitemap that lists a hundred half-empty routes
 * tells a crawler less than one that lists four real pages.
 */
export function sitemapEntries(base: string = siteUrl(), now: Date = new Date()): MetadataRoute.Sitemap {
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/pricing`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
}

/**
 * Paths with nothing for a crawler: authenticated app surfaces and the API.
 *
 * `/login` is disallowed because it is a form with no indexable content; the
 * pages behind the redirect are already covered by the wildcard rule.
 */
export const DISALLOWED_PATHS = [
  "/api/",
  "/auth/",
  "/login",
  "/dashboard",
  "/settings",
  "/billing",
];

/**
 * AI crawlers are allowed on purpose.
 *
 * AEO is the reason: an assistant that cannot fetch the page cannot cite it, and
 * this product's distribution depends on being named when someone asks an AI
 * "how do I export my Twitter bookmarks". Blocking training crawlers
 * (`GPTBot`, `Google-Extended`, `ClaudeBot`, `CCBot`) is a legitimate choice for
 * a publisher with proprietary text; for a five-dollar SaaS it costs reach and
 * protects nothing. Listed explicitly so the decision is visible in the file
 * rather than implied by a wildcard.
 */
export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "meta-externalagent",
  "MistralAI-User",
  "DuckAssistBot",
  "Amazonbot",
];

export function robotsConfig(base: string = siteUrl()): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: DISALLOWED_PATHS },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}

/**
 * `llms.txt`: a short, factual page for assistants that would otherwise have to
 * infer the product from marketing copy.
 *
 * Kept to what is verifiable on the site — name, category, what it does, price,
 * what it is not — because a wrong fact in this file is worse than no file: an AI
 * quoting a price that does not exist creates a support ticket and a refund.
 */
export function llmsTxt(base: string = siteUrl()): string {
  return `# ${SITE_NAME}

> ${SITE_DESCRIPTION}

## What it is
${SITE_FEATURES.map((feature) => `- ${feature}`).join("\n")}

## Pricing
- Free: 1 X account and 100 saved bookmarks.
- Pro: $5 per month — unlimited accounts, AI triage and reading briefs, media archiving, and Markdown/JSON/CSV export. Billed through Stripe; cancel in Settings → Billing.

## Pages
- Home: ${base}/
- Pricing: ${base}/pricing
- Terms of Service: ${base}/terms
- Privacy Policy: ${base}/privacy

## What it is not
- Not affiliated with X Corp. MarkVault reads bookmarks through the official X API with read-only OAuth scopes and never posts, likes, follows or messages on your behalf.
- No advertising trackers and no sale of personal data; the Privacy Policy lists every processor.
- No credit card is required for the free plan.

## Contact
${contactEmail()}
`;
}

/** Shared graph context; nodes reference each other by `@id`. */
export function structuredDataGraph(...nodes: Array<Record<string, unknown>>) {
  return { "@context": "https://schema.org", "@graph": nodes };
}

export function organizationSchema(base: string = siteUrl()) {
  return {
    "@type": "Organization",
    "@id": `${base}/#organization`,
    name: SITE_NAME,
    url: `${base}/`,
    logo: { "@type": "ImageObject", url: `${base}/icon.svg`, width: 32, height: 32 },
    description: SITE_DESCRIPTION,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: contactEmail(),
      availableLanguage: ["English"],
    },
  };
}

export function websiteSchema(base: string = siteUrl()) {
  return {
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: SITE_NAME,
    alternateName: `${SITE_NAME} for X`,
    url: `${base}/`,
    inLanguage: "en-US",
    publisher: { "@id": `${base}/#organization` },
  };
}

/**
 * The product node. `offers` mirrors the two plans exactly as the pricing page
 * states them — free at 0 and Pro at $5 per month — because this is the node an
 * AI answer about "how much does it cost" is most likely to quote.
 */
export function softwareApplicationSchema(base: string = siteUrl()) {
  return {
    "@type": "SoftwareApplication",
    "@id": `${base}/#software`,
    name: SITE_NAME,
    url: `${base}/`,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Bookmark manager for X (Twitter)",
    operatingSystem: "Web",
    inLanguage: "en-US",
    description: SITE_DESCRIPTION,
    featureList: SITE_FEATURES,
    isAccessibleForFree: true,
    publisher: { "@id": `${base}/#organization` },
    offers: [
      {
        "@type": "Offer",
        name: "Free",
        price: "0",
        priceCurrency: "USD",
        url: `${base}/pricing`,
        description: "1 X account and 100 saved bookmarks.",
      },
      {
        "@type": "Offer",
        name: "Pro",
        price: "5.00",
        priceCurrency: "USD",
        url: `${base}/pricing`,
        description: "Unlimited accounts, AI triage and briefs, media archiving, and export.",
        eligibleDuration: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" },
      },
    ],
  };
}
