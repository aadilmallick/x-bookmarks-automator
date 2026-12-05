import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { saveBrief } from "@/lib/briefs";
import { saveBriefSchema } from "@/lib/ai/schema";
import type { Brief } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Saved briefs, newest first. Bodies are included so the panel can render offline. */
export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view briefs.", 401);

  const { data, error } = await auth.supabase
    .from("briefs")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return jsonError("Could not load briefs.", 500);

  return jsonOk({ briefs: (data ?? []) as Brief[] });
}

/** Persist a brief that the client generated (or re-saved) as Markdown. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to save briefs.", 401);

  const parsed = await parseBody(request, saveBriefSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const brief = await saveBrief({
      supabase: auth.supabase,
      userId: auth.user.id,
      title: parsed.data.title,
      contentMd: parsed.data.contentMd,
      folderId: parsed.data.folderId ?? null,
      bookmarkCount: parsed.data.bookmarkCount,
    });
    return jsonOk({ brief }, 201);
  } catch (error) {
    console.error("[briefs] save failed", error instanceof Error ? error.message : error);
    return jsonError("Could not save that brief.", 500);
  }
}
