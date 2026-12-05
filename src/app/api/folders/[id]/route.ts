import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { folderUpdateSchema } from "@/lib/validation";
import type { Folder } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Rename, recolor, re-parent or re-describe a folder. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to edit folders.", 401);

  const { id } = await params;
  const parsed = await parseBody(request, folderUpdateSchema);
  if (!parsed.ok) return parsed.response;

  const patch: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.color !== undefined) patch.color = parsed.data.color;
  if (parsed.data.icon !== undefined) patch.icon = parsed.data.icon;
  if (parsed.data.aiDescription !== undefined) patch.ai_description = parsed.data.aiDescription;
  if (parsed.data.sortOrder !== undefined) patch.sort_order = parsed.data.sortOrder;

  if (parsed.data.parentId !== undefined) {
    if (parsed.data.parentId === id) return jsonError("A folder cannot be its own parent.", 422);

    if (parsed.data.parentId) {
      const { data: parent } = await auth.supabase
        .from("folders")
        .select("id")
        .eq("id", parsed.data.parentId)
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (!parent) return jsonError("Parent folder not found.", 422);
    }
    patch.parent_id = parsed.data.parentId;
  }

  const { data, error } = await auth.supabase
    .from("folders")
    .update(patch)
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("*")
    .maybeSingle<Folder>();

  if (error) return jsonError("Could not update the folder.", 500);
  if (!data) return jsonError("Folder not found.", 404);

  return jsonOk({ folder: data });
}

/** Delete a folder. Child folders cascade; bookmarks fall back to the Inbox. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to delete folders.", 401);

  const { id } = await params;

  const { data, error } = await auth.supabase
    .from("folders")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle<{ id: string }>();

  if (error) return jsonError("Could not delete the folder.", 500);
  if (!data) return jsonError("Folder not found.", 404);

  return jsonOk({ ok: true });
}
