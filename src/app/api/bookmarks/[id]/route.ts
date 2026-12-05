import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { BOOKMARK_SELECT, mapBookmarkRow, type RawBookmarkRow } from "@/lib/bookmarks";
import { deleteTweetMedia } from "@/lib/media";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { bookmarkUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** File, read, archive or re-quadrant a bookmark. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to edit bookmarks.", 401);

  const { id } = await params;
  const parsed = await parseBody(request, bookmarkUpdateSchema);
  if (!parsed.ok) return parsed.response;

  const patch: Record<string, unknown> = {};
  if (parsed.data.isRead !== undefined) patch.is_read = parsed.data.isRead;
  if (parsed.data.isArchived !== undefined) patch.is_archived = parsed.data.isArchived;
  if (parsed.data.quadrant !== undefined) patch.eisenhower_quadrant = parsed.data.quadrant;

  if (parsed.data.folderId !== undefined) {
    if (parsed.data.folderId) {
      const { data: folder } = await auth.supabase
        .from("folders")
        .select("id")
        .eq("id", parsed.data.folderId)
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (!folder) return jsonError("Folder not found.", 422);
    }
    patch.folder_id = parsed.data.folderId;
  }

  const { data: updated, error: updateError } = await auth.supabase
    .from("bookmarks")
    .update(patch)
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle<{ id: string }>();

  if (updateError) return jsonError("Could not update the bookmark.", 500);
  if (!updated) return jsonError("Bookmark not found.", 404);

  // Re-read through the joined select so the client gets tags + connection back.
  const { data, error } = await auth.supabase
    .from("bookmarks")
    .select(BOOKMARK_SELECT)
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .single<RawBookmarkRow>();

  if (error || !data) return jsonError("Could not load the updated bookmark.", 500);

  return jsonOk({ bookmark: mapBookmarkRow(data) });
}

/** Delete a bookmark and its archived media. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to delete bookmarks.", 401);

  const { id } = await params;

  const { data: existing } = await auth.supabase
    .from("bookmarks")
    .select("id, x_tweet_id")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle<{ id: string; x_tweet_id: string }>();

  if (!existing) return jsonError("Bookmark not found.", 404);

  const { error } = await auth.supabase
    .from("bookmarks")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);

  if (error) return jsonError("Could not delete the bookmark.", 500);

  try {
    await deleteTweetMedia(getAdminSupabase(), auth.user.id, existing.x_tweet_id);
  } catch {
    // Storage cleanup is best-effort; the row is already gone.
  }

  return jsonOk({ ok: true });
}
