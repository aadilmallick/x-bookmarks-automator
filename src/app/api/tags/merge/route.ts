import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { tagMergeSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Merge tags into a target tag.
 *
 * Order matters: re-link first, then delete the sources. Deleting first would
 * cascade the `bookmark_tags` rows and lose the association entirely.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to merge tags.", 401);

  const parsed = await parseBody(request, tagMergeSchema);
  if (!parsed.ok) return parsed.response;

  const { targetTagId } = parsed.data;
  const sourceIds = parsed.data.sourceTagIds.filter((id) => id !== targetTagId);
  if (sourceIds.length === 0) return jsonError("Pick at least one different tag to merge.", 422);

  const { data: target } = await auth.supabase
    .from("tags")
    .select("id")
    .eq("id", targetTagId)
    .eq("user_id", auth.user.id)
    .maybeSingle<{ id: string }>();
  if (!target) return jsonError("Target tag not found.", 404);

  const { data: sources } = await auth.supabase
    .from("tags")
    .select("id")
    .in("id", sourceIds)
    .eq("user_id", auth.user.id);

  const ownedSourceIds = (sources ?? []).map((row: { id: string }) => row.id);
  if (ownedSourceIds.length === 0) return jsonError("No matching source tags.", 404);

  const { data: links } = await auth.supabase
    .from("bookmark_tags")
    .select("bookmark_id")
    .in("tag_id", ownedSourceIds);

  const bookmarkIds = [...new Set((links ?? []).map((row: { bookmark_id: string }) => row.bookmark_id))];

  if (bookmarkIds.length > 0) {
    const { error: relinkError } = await auth.supabase
      .from("bookmark_tags")
      .upsert(
        bookmarkIds.map((bookmarkId) => ({ bookmark_id: bookmarkId, tag_id: targetTagId })),
        { onConflict: "bookmark_id,tag_id", ignoreDuplicates: true },
      );
    if (relinkError) return jsonError("Could not re-link bookmarks to the target tag.", 500);
  }

  const { error: deleteError } = await auth.supabase
    .from("tags")
    .delete()
    .in("id", ownedSourceIds)
    .eq("user_id", auth.user.id);

  if (deleteError) return jsonError("Could not remove the merged tags.", 500);

  return jsonOk({ merged: bookmarkIds.length });
}
