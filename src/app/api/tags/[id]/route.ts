import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { normalizeTag, slugToLabel } from "@/lib/slug";
import { tagUpdateSchema } from "@/lib/validation";
import type { Tag } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to edit tags.", 401);

  const { id } = await params;
  const parsed = await parseBody(request, tagUpdateSchema);
  if (!parsed.ok) return parsed.response;

  const patch: Record<string, unknown> = {};
  if (parsed.data.color !== undefined) patch.color = parsed.data.color;
  if (parsed.data.name !== undefined) {
    const slug = normalizeTag(parsed.data.name);
    if (!slug) return jsonError("Tag names need at least one letter or number.", 422);
    patch.name = slugToLabel(slug);
    patch.slug = slug;
  }

  const { data, error } = await auth.supabase
    .from("tags")
    .update(patch)
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("*")
    .maybeSingle<Tag>();

  if (error?.code === "23505") return jsonError("You already have a tag with that name.", 409);
  if (error) return jsonError("Could not update the tag.", 500);
  if (!data) return jsonError("Tag not found.", 404);

  return jsonOk({ tag: data });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to delete tags.", 401);

  const { id } = await params;

  const { data, error } = await auth.supabase
    .from("tags")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle<{ id: string }>();

  if (error) return jsonError("Could not delete the tag.", 500);
  if (!data) return jsonError("Tag not found.", 404);

  return jsonOk({ ok: true });
}
