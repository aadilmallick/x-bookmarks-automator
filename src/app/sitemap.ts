import type { MetadataRoute } from "next";
import { sitemapEntries } from "@/lib/seo";

/** Four real pages: the product, its price, and the two legal documents. */
export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries();
}
