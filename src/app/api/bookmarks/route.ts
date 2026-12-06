import { getAuthContext } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api";
import { BOOKMARK_SELECT, mapBookmarkRows, type RawBookmarkRow } from "@/lib/bookmarks";
import { bookmarkQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Bookmark query endpoint.
 *
 * Every filter is applied in Postgres so pagination and `count` stay correct.
 * `q` uses the generated `fts` column (GIN indexed) with websearch syntax, so
 * users can type `"model context" -prompt` like a search engine.
 */
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view bookmarks.", 401);

  const url = new URL(request.url);
  const parsed = bookmarkQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return jsonError("Invalid query parameters.", 422, parsed.error.issues);
  }

  const { q, connectionId, folderId, tagId, view, sort, limit, offset } = parsed.data;

  // Tag filtering needs the bookmark ids first: PostgREST cannot filter a
  // parent by a nested many-to-many condition.
  let tagFilteredIds: string[] | null = null;
  if (tagId) {
    const { data: links, error } = await auth.supabase
      .from("bookmark_tags")
      .select("bookmark_id")
      .eq("tag_id", tagId);
    if (error) return jsonError("Could not filter by tag.", 500);
    tagFilteredIds = [...new Set((links ?? []).map((row: { bookmark_id: string }) => row.bookmark_id))];
    if (tagFilteredIds.length === 0) return jsonOk({ bookmarks: [], total: 0, limit, offset });
  }

  let query = auth.supabase
    .from("bookmarks")
    .select(BOOKMARK_SELECT, { count: "exact" })
    .eq("user_id", auth.user.id);

  // View predicates. Archived is its own view; every other view hides archived.
  if (view === "inbox") {
    query = query.eq("is_archived", false).is("folder_id", null);
  } else if (view === "unread") {
    query = query.eq("is_archived", false).eq("is_read", false);
  } else if (view === "links") {
    query = query.eq("is_archived", false).eq("has_links", true);
  } else if (view === "archived") {
    query = query.eq("is_archived", true);
  } else if (view === "matrix") {
    query = query.eq("is_archived", false).not("eisenhower_quadrant", "is", null);
  }

  if (connectionId) query = query.eq("connection_id", connectionId);
  if (folderId) query = query.eq("folder_id", folderId);
  if (tagFilteredIds) query = query.in("id", tagFilteredIds);
  if (q) query = query.textSearch("fts", q, { type: "websearch", config: "english" });

  // Curriculum order is what AI auto-sort produced: basics first, then depth.
  // It only applies inside a folder; every other view stays reverse-chronological.
  if (sort === "curriculum" && folderId) {
    query = query
      .order("ai_order", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;

  if (error) {
    console.error("[bookmarks] query failed", error.message);
    return jsonError("Could not load bookmarks.", 500);
  }

  return jsonOk({
    bookmarks: mapBookmarkRows(data as unknown as RawBookmarkRow[]),
    total: count ?? 0,
    limit,
    offset,
  });
}
