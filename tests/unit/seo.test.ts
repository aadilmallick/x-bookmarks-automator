import { describe, expect, it } from "vitest";
import {
  AI_CRAWLERS,
  DISALLOWED_PATHS,
  FALLBACK_SITE_URL,
  SITE_DESCRIPTION,
  llmsTxt,
  organizationSchema,
  robotsConfig,
  siteUrl,
  sitemapEntries,
  softwareApplicationSchema,
  structuredDataGraph,
  websiteSchema,
} from "@/lib/seo";

/**
 * These are the strings a crawler and an AI assistant will quote about the
 * product, so they get the same treatment as an API contract: the price, the
 * canonical origin, the crawl policy and the four real pages are pinned here.
 */
const BASE = "https://markvault.test";

describe("siteUrl", () => {
  it("returns an origin with no trailing slash", () => {
    const url = siteUrl();
    expect(url.startsWith("http")).toBe(true);
    expect(url.endsWith("/")).toBe(false);
  });

  it("falls back to the current deployment when the variable is unset", () => {
    const previous = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    try {
      expect(siteUrl()).toBe(FALLBACK_SITE_URL);
    } finally {
      if (previous !== undefined) process.env.NEXT_PUBLIC_APP_URL = previous;
    }
  });
});

describe("sitemapEntries", () => {
  it("lists exactly the four indexable pages, as absolute URLs", () => {
    const entries = sitemapEntries(BASE, new Date("2026-12-07T00:00:00.000Z"));
    expect(entries.map((entry) => entry.url)).toEqual([
      `${BASE}/`,
      `${BASE}/pricing`,
      `${BASE}/terms`,
      `${BASE}/privacy`,
    ]);
    expect(entries[0]?.priority).toBe(1);
  });

  it("keeps authenticated app surfaces out of the sitemap", () => {
    const urls = sitemapEntries(BASE).map((entry) => entry.url);
    for (const path of ["/dashboard", "/settings", "/billing", "/login"]) {
      expect(urls).not.toContain(`${BASE}${path}`);
    }
  });
});

describe("robotsConfig", () => {
  it("points crawlers at the sitemap", () => {
    expect(robotsConfig(BASE).sitemap).toBe(`${BASE}/sitemap.xml`);
  });

  it("allows search crawlers and blocks the API and app routes", () => {
    const rules = robotsConfig(BASE).rules;
    const wildcard = Array.isArray(rules) ? rules[0] : rules;
    expect(wildcard).toMatchObject({ userAgent: "*", allow: "/" });
    expect(wildcard?.disallow).toEqual(DISALLOWED_PATHS);
    expect(DISALLOWED_PATHS).toContain("/api/");
  });

  it("names the AI crawlers explicitly rather than relying on the wildcard", () => {
    const rules = robotsConfig(BASE).rules;
    const ai = Array.isArray(rules) ? rules[1] : rules;
    expect(ai?.userAgent).toEqual(AI_CRAWLERS);
    for (const crawler of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot"]) {
      expect(AI_CRAWLERS).toContain(crawler);
    }
  });

  it("never disallows the pages the sitemap advertises", () => {
    for (const path of ["/pricing", "/terms", "/privacy"]) {
      expect(DISALLOWED_PATHS.some((blocked) => path.startsWith(blocked))).toBe(false);
    }
  });
});

describe("llmsTxt", () => {
  const text = llmsTxt(BASE);

  it("opens with the product name and a quotable summary", () => {
    expect(text.startsWith("# MarkVault")).toBe(true);
    expect(text).toContain(`> ${SITE_DESCRIPTION}`);
  });

  it("states the price the pricing page states", () => {
    expect(text).toContain("$5 per month");
    expect(text).toContain("100 saved bookmarks");
  });

  it("links every page in the sitemap", () => {
    for (const path of ["/", "/pricing", "/terms", "/privacy"]) {
      expect(text).toContain(`${BASE}${path}`);
    }
  });

  it("says what the product is not, so an answer cannot overclaim", () => {
    expect(text).toContain("Not affiliated with X Corp");
  });
});

describe("structured data", () => {
  const organization = organizationSchema(BASE);
  const website = websiteSchema(BASE);
  const app = softwareApplicationSchema(BASE);

  it("uses one @id per node and cross-references them", () => {
    expect(organization["@id"]).toBe(`${BASE}/#organization`);
    expect(website.publisher).toEqual({ "@id": `${BASE}/#organization` });
    expect(app.publisher).toEqual({ "@id": `${BASE}/#organization` });
  });

  it("describes the product with machine-readable offers", () => {
    expect(app["@type"]).toBe("SoftwareApplication");
    expect(app.applicationCategory).toBe("BusinessApplication");
    expect(app.offers).toHaveLength(2);
    const pro = (app.offers as Array<Record<string, unknown>>)[1];
    expect(pro).toMatchObject({ name: "Pro", price: "5.00", priceCurrency: "USD" });
    expect(pro?.url).toBe(`${BASE}/pricing`);
  });

  it("wraps the nodes in a single graph with the schema.org context once", () => {
    const graph = structuredDataGraph(organization, website);
    expect(graph["@context"]).toBe("https://schema.org");
    expect(graph["@graph"]).toHaveLength(2);
  });
});
