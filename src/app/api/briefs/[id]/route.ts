import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { deleteBrief } from "@/lib/briefs";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to delete briefs.", 401);

  const { id } = await params;

  try {
    const deleted = await deleteBrief({
      supabase: auth.supabase,
      userId: auth.user.id,
      briefId: id,
    });
    if (!deleted) return jsonError("Brief not found.", 404);
    return jsonOk({ ok: true });
  } catch (error) {
    console.error("[briefs] delete failed", error instanceof Error ? error.message : error);
    return jsonError("Could not delete that brief.", 500);
  }
}
