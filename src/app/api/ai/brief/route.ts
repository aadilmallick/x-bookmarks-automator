import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { loadBriefSource, renderBriefMarkdown, streamBrief } from "@/lib/ai/brief";
import { briefRequestSchema } from "@/lib/ai/schema";
import { isActiveSubscription } from "@/lib/plan";
import { AI_OPT_OUT_MESSAGE, isAiEnabled } from "@/lib/ai/access";
import { saveBrief } from "@/lib/briefs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Generate a Markdown reading brief.
 *
 * `save: false` (default) streams plain text so the UI can render as it arrives.
 * `save: true` renders the whole document, persists it and returns the row.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to generate a brief.", 401);

  const profile = await getProfile(auth.supabase, auth.user.id);
  if (!isAiEnabled(profile)) return jsonError(AI_OPT_OUT_MESSAGE, 403);
  if (!isActiveSubscription(profile)) {
    return jsonError("Reading briefs are a Pro feature. Upgrade to use them.", 402);
  }

  const parsed = await parseBody(request, briefRequestSchema);
  if (!parsed.ok) return parsed.response;

  const { folderId, bookmarkIds, save, title } = parsed.data;

  const source = await loadBriefSource({
    supabase: auth.supabase,
    userId: auth.user.id,
    folderId: folderId ?? null,
    bookmarkIds,
  });

  if (!source) {
    return jsonError("There are no bookmarks in that selection yet.", 404);
  }

  try {
    if (save) {
      const contentMd = await renderBriefMarkdown(source);
      const brief = await saveBrief({
        supabase: auth.supabase,
        userId: auth.user.id,
        title: title ?? `${source.title} brief`,
        contentMd,
        folderId: folderId ?? null,
        bookmarkCount: source.bookmarks.length,
      });
      return jsonOk({ brief }, 201);
    }

    const result = streamBrief(source);
    return result.toTextStreamResponse({
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    console.error("[ai/brief] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not generate that brief. Please try again.", 502);
  }
}
