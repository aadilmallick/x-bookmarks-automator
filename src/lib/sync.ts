import { getProfile } from "@/lib/auth";
import { archiveMediaItems } from "@/lib/media";
import { isActiveSubscription, limitsFor, syncBudget } from "@/lib/plan";
import { fetchBookmarksPage, mapTweetToRow, XApiError } from "@/lib/x-api";
import { ensureFreshToken, loadCredentials } from "@/lib/x-tokens";
import type { BookmarkInsertRow } from "@/lib/x-api";
import type { XConnection } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Bookmark sync engine.
 *
 * Design constraints from X's 2026 pay-per-use pricing:
 *   - Every read costs money, so incremental syncs stop at the first page whose
 *     tweets are all already stored.
 *   - Free accounts are capped at 100 stored bookmarks; Pro platform-app
 *     accounts at 800 reads per run. BYO-app connections are billed to the user.
 *
 * Correctness constraints:
 *   - `(connection_id, x_tweet_id)` is unique, so re-running a sync is safe.
 *   - X rotates refresh tokens, so a refresh is persisted before the next read.
 *   - A 401 mid-run retries exactly once with a forced refresh.
 */

export interface SyncResult {
  inserted: number;
  scanned: number;
  pages: number;
  stoppedReason: "complete" | "cap_reached" | "incremental_stop";
  nextCursor: string | null;
}

export interface SyncArgs {
  /** User-scoped client: every write is still subject to RLS. */
  supabase: SupabaseClient;
  /** Service-role client: token vault + media uploads only. */
  admin: SupabaseClient;
  userId: string;
  connectionId: string;
  full?: boolean;
  fetchImpl?: typeof fetch;
}

export class SyncError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "no_credentials" | "plan_limit" | "x_api",
  ) {
    super(message);
    this.name = "SyncError";
  }
}

export async function syncConnection({
  supabase,
  admin,
  userId,
  connectionId,
  full = false,
  fetchImpl = fetch,
}: SyncArgs): Promise<SyncResult> {
  const { data: connection, error: connectionError } = await supabase
    .from("x_connections")
    .select("*")
    .eq("id", connectionId)
    .eq("user_id", userId)
    .maybeSingle<XConnection>();

  if (connectionError) throw new SyncError(connectionError.message, "x_api");
  if (!connection) throw new SyncError("Connection not found.", "not_found");

  const profile = await getProfile(supabase, userId);
  const limits = limitsFor(profile);
  const pro = isActiveSubscription(profile);

  await supabase
    .from("x_connections")
    .update({ sync_status: "syncing", last_error: null })
    .eq("id", connection.id)
    .eq("user_id", userId);

  try {
    const { count: storedCount } = await supabase
      .from("bookmarks")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", connection.id);

    const budget = syncBudget({
      limits,
      storedCount: storedCount ?? 0,
      authMode: connection.auth_mode,
    });

    if (budget <= 0) {
      throw new SyncError(
        "You have reached the free plan's bookmark limit. Upgrade to Pro to keep syncing.",
        "plan_limit",
      );
    }

    const credentials = await loadCredentials(admin, connection.id);
    if (!credentials) throw new SyncError("No credentials stored for this connection.", "no_credentials");

    const token = await ensureFreshToken({
      admin,
      connection: { id: connection.id, auth_mode: connection.auth_mode, byo_client_id: connection.byo_client_id },
      fetchImpl,
    });

    let accessToken = token.accessToken;
    let paginationToken: string | undefined = full ? undefined : (connection.sync_cursor ?? undefined);
    let scanned = 0;
    let pages = 0;
    let inserted = 0;
    let stoppedReason: SyncResult["stoppedReason"] = "complete";
    let retriedAuth = false;

    while (budget - scanned > 0) {
      let page;
      try {
        page = await fetchBookmarksPage({
          accessToken,
          xUserId: connection.x_user_id,
          paginationToken,
          maxResults: Math.min(100, budget - scanned),
          fetchImpl,
        });
      } catch (error) {
        // A token can be revoked between the freshness check and the read.
        if (error instanceof XApiError && error.code === "unauthorized" && !retriedAuth) {
          retriedAuth = true;
          const forced = await ensureFreshToken({
            admin,
            connection: {
              id: connection.id,
              auth_mode: connection.auth_mode,
              byo_client_id: connection.byo_client_id,
            },
            fetchImpl,
          });
          accessToken = forced.accessToken;
          continue;
        }
        throw error;
      }

      pages += 1;
      const tweets = page.data ?? [];
      if (tweets.length === 0) {
        stoppedReason = "complete";
        break;
      }

      const pageIds = tweets.map((tweet) => tweet.id);
      const { data: existing } = await supabase
        .from("bookmarks")
        .select("x_tweet_id")
        .eq("connection_id", connection.id)
        .in("x_tweet_id", pageIds);

      const existingIds = new Set((existing ?? []).map((row: { x_tweet_id: string }) => row.x_tweet_id));

      // Incremental stop: the newest page is fully known, so everything older is too.
      if (!full && existing && existingIds.size === pageIds.length) {
        stoppedReason = "incremental_stop";
        break;
      }

      const freshTweets = tweets.filter((tweet) => !existingIds.has(tweet.id));
      const rows: BookmarkInsertRow[] = [];

      for (const tweet of freshTweets) {
        if (scanned >= budget) {
          stoppedReason = "cap_reached";
          break;
        }
        const row = mapTweetToRow(tweet, page, {
          userId,
          connectionId: connection.id,
          order: scanned,
        });

        if (pro && limits.mediaArchive && row.media_items.length > 0) {
          row.media_items = await archiveMediaItems({
            admin,
            userId,
            tweetId: tweet.id,
            items: row.media_items,
            fetchImpl,
          });
        }

        rows.push(row);
        scanned += 1;
      }

      if (rows.length > 0) {
        const { data: written, error: insertError } = await supabase
          .from("bookmarks")
          .upsert(rows, { onConflict: "connection_id,x_tweet_id", ignoreDuplicates: true })
          .select("id");

        if (insertError) throw new SyncError(insertError.message, "x_api");
        inserted += written?.length ?? 0;
      }

      if (scanned >= budget) {
        stoppedReason = "cap_reached";
        break;
      }

      paginationToken = page.meta?.next_token;
      if (!paginationToken) {
        stoppedReason = "complete";
        break;
      }
    }

    await supabase
      .from("x_connections")
      .update({
        sync_status: "idle",
        last_synced_at: new Date().toISOString(),
        sync_cursor: paginationToken ?? null,
        last_error: null,
      })
      .eq("id", connection.id)
      .eq("user_id", userId);

    return { inserted, scanned, pages, stoppedReason, nextCursor: paginationToken ?? null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    await supabase
      .from("x_connections")
      .update({ sync_status: "error", last_error: message.slice(0, 500) })
      .eq("id", connection.id)
      .eq("user_id", userId);
    throw error;
  }
}
