import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { syncConnection, SyncError } from "@/lib/sync";
import { startAutoOrganizeAfterSync } from "@/lib/ai/auto-organize";
import { syncRequestSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
/** Media archival plus multiple X API pages can exceed the default budget. */
export const maxDuration = 60;

/**
 * Sync bookmarks for one connection.
 *
 * Quotas, incremental cursors and media archival all live in `syncConnection`
 * so this handler stays a thin, auditable authorization boundary.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to sync bookmarks.", 401);

  const { id } = await params;

  const parsed = await parseBody(request, syncRequestSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await syncConnection({
      supabase: auth.supabase,
      admin: getAdminSupabase(),
      userId: auth.user.id,
      connectionId: id,
      full: parsed.data.full,
    });
    // Opt-in follow-up: organize the Inbox while the user is still looking at
    // the result. Never fails the sync — see `startAutoOrganizeAfterSync`.
    const autoOrganizeJobId = await startAutoOrganizeAfterSync({
      supabase: auth.supabase,
      userId: auth.user.id,
      inserted: result.inserted,
    });

    return jsonOk({ result, autoOrganizeJobId });
  } catch (error) {
    if (error instanceof SyncError) {
      const status =
        error.code === "not_found" || error.code === "no_credentials"
          ? 404
          : error.code === "plan_limit"
            ? 402
            : 502;
      return jsonError(error.message, status);
    }
    console.error("[x/sync] failed", error instanceof Error ? error.message : error);
    return jsonError("Sync failed. Check the connection and try again.", 502);
  }
}
