import { NextResponse } from "next/server";
import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { limitsFor } from "@/lib/plan";
import { profilePreferencesSchema } from "@/lib/validation";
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

/**
 * Update AI preferences.
 *
 * Only these two columns are writable. Billing columns are guarded by a
 * database trigger, and the update runs through the caller's RLS-scoped client,
 * so the row it can touch is always the caller's own.
 */
export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to change your preferences.", 401);

  const parsed = await parseBody(request, profilePreferencesSchema);
  if (!parsed.ok) return parsed.response;

  const patch: Record<string, boolean> = {};
  if (parsed.data.aiEnabled !== undefined) patch.ai_enabled = parsed.data.aiEnabled;
  if (parsed.data.autoOrganizeAfterSync !== undefined) {
    patch.auto_organize_after_sync = parsed.data.autoOrganizeAfterSync;
  }

  const { data, error } = await auth.supabase
    .from("profiles")
    .update(patch)
    .eq("id", auth.user.id)
    .select("*")
    .single<Profile>();

  if (error || !data) {
    console.error("[profile] update failed", error?.message ?? "no row returned");
    return jsonError("Could not save that preference.", 500);
  }

  return NextResponse.json(
    { profile: data },
    { headers: { "Cache-Control": "no-store" } },
  );
}
