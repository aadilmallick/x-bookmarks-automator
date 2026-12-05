import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { categorizeBookmarks } from "@/lib/ai/categorize";
import { categorizeRequestSchema } from "@/lib/ai/schema";
import { isActiveSubscription } from "@/lib/plan";

export const dynamic = "force-dynamic";
/** A 120-bookmark batch is 10 model calls; give it room. */
export const maxDuration = 120;

/**
 * AI auto-categorization.
 *
 * Pro-only: every call spends real credits, so the plan check happens before
 * the model is touched. The endpoint also caps the batch size (120 ids) to keep
 * a single request bounded.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to organize bookmarks.", 401);

  const profile = await getProfile(auth.supabase, auth.user.id);
  if (!isActiveSubscription(profile)) {
    return jsonError("AI auto-organize is a Pro feature. Upgrade to use it.", 402);
  }

  const parsed = await parseBody(request, categorizeRequestSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await categorizeBookmarks(parsed.data.bookmarkIds, {
      supabase: auth.supabase,
      userId: auth.user.id,
    });
    return jsonOk({ result });
  } catch (error) {
    console.error("[ai/categorize] failed", error instanceof Error ? error.message : error);
    return jsonError("AI organize failed. Your bookmarks were left untouched.", 502);
  }
}
