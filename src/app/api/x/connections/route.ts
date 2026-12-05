import { getAuthContext } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api";
import type { XConnection } from "@/lib/types";

export const dynamic = "force-dynamic";

/** List the caller's connected X accounts. RLS already scopes this to them. */
export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view your connections.", 401);

  const { data, error } = await auth.supabase
    .from("x_connections")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: true });

  if (error) return jsonError("Could not load connections.", 500);

  return jsonOk({ connections: (data ?? []) as XConnection[] });
}
