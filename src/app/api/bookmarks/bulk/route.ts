import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { bookmarkBulkSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Bulk operations.
 *
 * Ids are never trusted: every statement is also filtered by `user_id`, and tag
 * ids are re-validated against the caller's own tags before linking.
 */
export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to edit bookmarks.", 401);

  const parsed = await parseBody(request, bookmarkBulkSchema);
  if (!parsed.ok) return parsed.response;

  const { ids, folderId, addTagIds, removeTagIds, isArchived, isRead } = parsed.data;

  // Confirm the folder belongs to the caller before filing anything into it.
  if (folderId) {
    const { data: folder } = await auth.supabase
      .from("folders")
      .select("id")
      .eq("id", folderId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!folder) return jsonError("Folder not found.", 422);
  }

  // Which of the requested ids does the caller actually own?
  const { data: owned, error: ownedError } = await auth.supabase
    .from("bookmarks")
    .select("id")
    .in("id", ids)
    .eq("user_id", auth.user.id);

  if (ownedError) return jsonError("Could not load bookmarks.", 500);

  const ownedIds = (owned ?? []).map((row: { id: string }) => row.id);
  if (ownedIds.length === 0) return jsonError("No matching bookmarks.", 404);

  const patch: Record<string, unknown> = {};
  if (folderId !== undefined) patch.folder_id = folderId;
  if (isArchived !== undefined) patch.is_archived = isArchived;
  if (isRead !== undefined) patch.is_read = isRead;

  if (Object.keys(patch).length > 0) {
    const { error } = await auth.supabase
      .from("bookmarks")
      .update(patch)
      .in("id", ownedIds)
      .eq("user_id", auth.user.id);
    if (error) return jsonError("Could not update the selected bookmarks.", 500);
  }

  if (addTagIds && addTagIds.length > 0) {
    const { data: tags } = await auth.supabase
      .from("tags")
      .select("id")
      .in("id", addTagIds)
      .eq("user_id", auth.user.id);

    const tagIds = (tags ?? []).map((row: { id: string }) => row.id);
    if (tagIds.length > 0) {
      const rows = ownedIds.flatMap((bookmarkId: string) =>
        tagIds.map((tagId: string) => ({ bookmark_id: bookmarkId, tag_id: tagId })),
      );
      const { error } = await auth.supabase
        .from("bookmark_tags")
        .upsert(rows, { onConflict: "bookmark_id,tag_id", ignoreDuplicates: true });
      if (error) return jsonError("Could not add tags to the selected bookmarks.", 500);
    }
  }

  if (removeTagIds && removeTagIds.length > 0) {
    const { error } = await auth.supabase
      .from("bookmark_tags")
      .delete()
      .in("bookmark_id", ownedIds)
      .in("tag_id", removeTagIds);
    if (error) return jsonError("Could not remove tags from the selected bookmarks.", 500);
  }

  return jsonOk({ updated: ownedIds.length });
}
