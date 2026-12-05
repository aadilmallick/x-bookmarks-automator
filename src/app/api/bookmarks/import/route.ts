import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { importSchema } from "@/lib/validation";
import type { ExternalUrl } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Backfill bookmarks from an X data export, at zero API cost.
 *
 * The export format is not stable, so every field is read through a list of
 * aliases and anything unusable is skipped rather than failing the batch.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to import bookmarks.", 401);

  const parsed = await parseBody(request, importSchema);
  if (!parsed.ok) return parsed.response;

  const { connectionId, bookmarks } = parsed.data;

  const { data: connection } = await auth.supabase
    .from("x_connections")
    .select("id")
    .eq("id", connectionId)
    .eq("user_id", auth.user.id)
    .maybeSingle<{ id: string }>();

  if (!connection) return jsonError("Connect that X account first.", 422);

  const rows = bookmarks
    .map((record, index) => normalizeImportedBookmark(record, index, auth.user.id, connection.id))
    .filter((row): row is NonNullable<typeof row> => row !== null);

  if (rows.length === 0) {
    return jsonError("None of those items looked like bookmarks.", 422);
  }

  const { data: written, error } = await auth.supabase
    .from("bookmarks")
    .upsert(rows, { onConflict: "connection_id,x_tweet_id", ignoreDuplicates: true })
    .select("id");

  if (error) {
    console.error("[bookmarks/import] failed", error.message);
    return jsonError("Could not import the bookmarks.", 500);
  }

  return jsonOk({
    imported: written?.length ?? 0,
    skipped: bookmarks.length - rows.length + (rows.length - (written?.length ?? 0)),
  }, 201);
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function nested(record: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
  const value = record[key];
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

function normalizeImportedBookmark(
  record: Record<string, unknown>,
  index: number,
  userId: string,
  connectionId: string,
) {
  const tweetId = pickString(record, ["id", "id_str", "tweet_id", "tweetId", "rest_id"]);
  if (!tweetId || !/^\d{1,25}$/.test(tweetId)) return null;

  const user = nested(record, "user") ?? nested(record, "author") ?? {};
  const handle =
    pickString(record, ["screen_name", "handle", "username", "author_handle"]) ??
    pickString(user, ["screen_name", "username", "handle"]);
  if (!handle) return null;

  const text = pickString(record, ["full_text", "text", "content", "tweet_text"]) ?? "";
  const createdAt =
    pickString(record, ["created_at", "createdAt", "posted_at", "time", "timestamp"]) ?? null;

  const urls: ExternalUrl[] = [];
  const entities = nested(record, "entities");
  const rawUrls = (entities?.urls ?? record.urls) as unknown;
  if (Array.isArray(rawUrls)) {
    for (const entry of rawUrls.slice(0, 8)) {
      if (typeof entry !== "object" || entry === null) continue;
      const urlRecord = entry as Record<string, unknown>;
      const url = typeof urlRecord.expanded_url === "string" ? urlRecord.expanded_url : urlRecord.url;
      if (typeof url !== "string") continue;
      let host: string | undefined;
      try {
        host = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        host = undefined;
      }
      urls.push({ url, host });
    }
  }

  // Parse created_at only when it is a real date; X exports use RFC 2822.
  let tweetCreatedAt: string | null = null;
  if (createdAt) {
    const asDate = new Date(createdAt);
    if (!Number.isNaN(asDate.getTime())) tweetCreatedAt = asDate.toISOString();
  }

  return {
    user_id: userId,
    connection_id: connectionId,
    x_tweet_id: tweetId,
    author_handle: handle.replace(/^@/, ""),
    author_name: pickString(user, ["name", "display_name"]) ?? null,
    author_avatar: null,
    full_text: text,
    external_urls: urls,
    media_items: [],
    tweet_created_at: tweetCreatedAt,
    // Preserve export order so the newest-first ordering is meaningful.
    bookmarked_order: index,
  };
}
