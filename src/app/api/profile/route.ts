import { getAuthContext, getProfile } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api";
import { limitsFor } from "@/lib/plan";
import type { Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

/** The caller's profile plus live usage against their plan limits. */
export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view your profile.", 401);

  const profile = await getProfile(auth.supabase, auth.user.id);

  const [connections, bookmarks] = await Promise.all([
    auth.supabase
      .from("x_connections")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.user.id),
    auth.supabase
      .from("bookmarks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.user.id),
  ]);

  const resolved: Profile =
    profile ?? {
      id: auth.user.id,
      email: auth.user.email ?? "",
      stripe_customer_id: null,
      subscription_status: "free",
      subscription_tier: "free",
      current_period_end: null,
      created_at: new Date().toISOString(),
    };

  const limits = limitsFor(resolved);

  return jsonOk({
    profile: resolved,
    usage: {
      connections: connections.count ?? 0,
      bookmarks: bookmarks.count ?? 0,
    },
    limits: {
      maxConnections: Number.isFinite(limits.maxConnections) ? limits.maxConnections : null,
      maxBookmarksStored: Number.isFinite(limits.maxBookmarksStored) ? limits.maxBookmarksStored : null,
      maxBookmarksPerSync: Number.isFinite(limits.maxBookmarksPerSync) ? limits.maxBookmarksPerSync : null,
      aiCategorize: limits.aiCategorize,
    },
  });
}
