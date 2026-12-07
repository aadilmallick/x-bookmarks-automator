import { llmsTxt } from "@/lib/seo";

/**
 * `/llms.txt` — the file an AI assistant reads when it wants the facts without
 * parsing marketing copy. Content is built in `src/lib/seo.ts` and unit tested, so
 * a price change has one place to land.
 *
 * Static on purpose: nothing here is per-user, and a CDN-cacheable text file is
 * cheapest for everyone.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(llmsTxt(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
