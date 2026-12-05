import { getAuthContext } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api";
import { signedMediaUrl } from "@/lib/media";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Mint a short-lived signed URL for one archived asset.
 *
 * The bucket is private and its objects live under `{userId}/...`. The prefix is
 * checked against the verified user id before signing, so a guessed path cannot
 * be used to read another user's media.
 */
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view media.", 401);

  const path = new URL(request.url).searchParams.get("path");
  if (!path) return jsonError("A media path is required.", 400);

  if (!path.startsWith(`${auth.user.id}/`) || path.includes("..")) {
    return jsonError("You do not have access to that file.", 403);
  }

  const url = await signedMediaUrl(getAdminSupabase(), path);
  if (!url) return jsonError("Could not sign that media URL.", 404);

  return jsonOk({ url });
}
