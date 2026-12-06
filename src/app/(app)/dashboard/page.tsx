import { redirect } from "next/navigation";
import { Workspace } from "@/components/workspace";
import type { WorkspaceCounts } from "@/components/workspace";
import type { ViewKey } from "@/components/lib/views";
import { getAuthContext } from "@/lib/auth";
import { isAgentChatEnabled } from "@/lib/env";
import { isActiveSubscription } from "@/lib/plan";
import type { BookmarkWithRelations, Folder, Profile, Tag, XConnection } from "@/lib/types";

export const metadata = { title: "Vault" };
export const dynamic = "force-dynamic";

interface RawBookmarkRow {
  id: string;
  bookmark_tags?: Array<{ tags: Tag | null }> | null;
  connection?: Pick<XConnection, "id" | "x_username" | "avatar_url"> | null;
}

const BOOKMARK_SELECT =
  "*, bookmark_tags(tags(id,name,slug,color)), connection:x_connections(id,x_username,avatar_url)";

/**
 * Dashboard shell.
 *
 * All first-paint data is loaded here, on the server, through the RLS-scoped
 * client. The client workspace then only re-fetches when filters change.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login?next=/dashboard");

  const { supabase, user } = auth;
  const params = await searchParams;

  const [profileResult, connectionsResult, foldersResult, tagsResult, bookmarksResult, countsResult, briefCountResult] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle<Profile>(),
      supabase
        .from("x_connections")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
      supabase.from("folders").select("*").eq("user_id", user.id).order("sort_order", { ascending: true }),
      supabase.from("tags").select("*").eq("user_id", user.id).order("name", { ascending: true }),
      supabase
        .from("bookmarks")
        .select(BOOKMARK_SELECT, { count: "exact" })
        .eq("user_id", user.id)
        .eq("is_archived", false)
        .order("created_at", { ascending: false })
        .limit(60)
        .returns<RawBookmarkRow[]>(),
      Promise.all([
        supabase.from("bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("folder_id", null).eq("is_archived", false),
        supabase.from("bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_read", false).eq("is_archived", false),
        supabase.from("bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_archived", true),
        supabase.from("bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      ]),
      supabase.from("briefs").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    ]);

  const profile: Profile =
    profileResult.data ?? {
      id: user.id,
      email: user.email ?? "",
      stripe_customer_id: null,
      subscription_status: "free",
      subscription_tier: "free",
      current_period_end: null,
      created_at: new Date().toISOString(),
    };

  const connections = (connectionsResult.data ?? []) as XConnection[];
  const folders = (foldersResult.data ?? []) as Folder[];
  const tags = (tagsResult.data ?? []) as Tag[];

  const rows = bookmarksResult.data ?? [];
  const bookmarks: BookmarkWithRelations[] = rows.map((row) => {
    const { bookmark_tags, connection, ...rest } = row;
    return {
      ...(rest as unknown as BookmarkWithRelations),
      tags: (bookmark_tags ?? [])
        .map((link) => link.tags)
        .filter((tag): tag is Tag => tag !== null),
      connection: connection ?? null,
    };
  });

  const [inbox, unread, archived, all] = countsResult;
  const counts: WorkspaceCounts = {
    views: {
      inbox: inbox.count ?? 0,
      unread: unread.count ?? 0,
      archived: archived.count ?? 0,
      all: all.count ?? 0,
      briefs: briefCountResult.count ?? 0,
    } satisfies Partial<Record<ViewKey, number>>,
  };

  const connectedHandle = params.connected ? params.connected.replace(/^@/, "") : null;

  return (
    <Workspace
      profile={profile}
      isPro={isActiveSubscription(profile)}
      initialConnections={connections}
      initialFolders={folders}
      initialTags={tags}
      initialBookmarks={bookmarks}
      initialTotal={bookmarksResult.count ?? bookmarks.length}
      counts={counts}
      platformConfigured={Boolean(
        process.env.X_PLATFORM_CLIENT_ID && process.env.X_PLATFORM_CLIENT_SECRET,
      )}
      connectedHandle={connectedHandle}
      oauthError={params.error ?? null}
      agentChatEnabled={isAgentChatEnabled()}
    />
  );
}

