import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { safeSlug } from "@/lib/slug";
import { folderCreateSchema } from "@/lib/validation";
import type { Folder } from "@/lib/types";

export const dynamic = "force-dynamic";

/** List the caller's folders, newest sort order last. */
export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view folders.", 401);

  const { data, error } = await auth.supabase
    .from("folders")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) return jsonError("Could not load folders.", 500);

  return jsonOk({ folders: (data ?? []) as Folder[] });
}

/** Create a folder. Slugs are unique per user and derived from the name. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to create folders.", 401);

  const parsed = await parseBody(request, folderCreateSchema);
  if (!parsed.ok) return parsed.response;

  const { name, color, icon, parentId, aiDescription, connectionId } = parsed.data;

  // A parent must belong to the caller; RLS does not validate FK targets.
  if (parentId) {
    const { data: parent } = await auth.supabase
      .from("folders")
      .select("id")
      .eq("id", parentId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!parent) return jsonError("Parent folder not found.", 422);
  }

  if (connectionId) {
    const { data: connection } = await auth.supabase
      .from("x_connections")
      .select("id")
      .eq("id", connectionId)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!connection) return jsonError("X account not found.", 422);
  }

  const base = safeSlug(name, "folder");

  // Retry with a numeric suffix on the unique (user_id, slug) constraint.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;

    const { data, error } = await auth.supabase
      .from("folders")
      .insert({
        user_id: auth.user.id,
        name,
        slug,
        color,
        icon,
        parent_id: parentId ?? null,
        ai_description: aiDescription ?? null,
        connection_id: connectionId ?? null,
      })
      .select("*")
      .single<Folder>();

    if (!error && data) return jsonOk({ folder: data }, 201);

    // 23505 = unique_violation; only that error is worth retrying.
    if (error?.code !== "23505") {
      return jsonError("Could not create the folder.", 500);
    }
  }

  return jsonError("Could not find a free folder name. Try a slightly different name.", 409);
}
