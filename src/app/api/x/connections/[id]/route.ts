import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { clientForConnection, loadCredentials } from "@/lib/x-tokens";
import { revokeXToken } from "@/lib/x-oauth";
import type { XConnection } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Disconnect an X account.
 *
 * Token revocation at X is best-effort: the local connection is deleted even if
 * X is unreachable, because the user's intent is to stop MarkVault reading.
 * Deleting the row cascades to x_connection_secrets and bookmarks.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to disconnect an account.", 401);

  const { id } = await params;
  const admin = getAdminSupabase();

  const { data: connection } = await auth.supabase
    .from("x_connections")
    .select("id, auth_mode, byo_client_id")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle<Pick<XConnection, "id" | "auth_mode" | "byo_client_id">>();

  if (!connection) return jsonError("Connection not found.", 404);

  try {
    const credentials = await loadCredentials(admin, connection.id);
    if (credentials) {
      const client = clientForConnection(connection, credentials.byoClientSecret);
      await revokeXToken({ ...client, token: credentials.refreshToken });
    }
  } catch (error) {
    // Revocation failure must not block the disconnect.
    console.warn("[x/connections] revoke failed", error instanceof Error ? error.message : error);
  }

  const { error } = await auth.supabase
    .from("x_connections")
    .delete()
    .eq("id", connection.id)
    .eq("user_id", auth.user.id);

  if (error) return jsonError("Could not disconnect the account.", 500);

  return jsonOk({ ok: true });
}
