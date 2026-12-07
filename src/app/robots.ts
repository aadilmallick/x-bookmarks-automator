import type { MetadataRoute } from "next";
import { robotsConfig } from "@/lib/seo";

/**
 * Crawl policy lives in `src/lib/seo.ts` so the allow-list, the disallow-list and
 * the AI-crawler list are unit tested instead of being string literals in a route
 * file nobody opens.
 */
export default function robots(): MetadataRoute.Robots {
  return robotsConfig();
}
