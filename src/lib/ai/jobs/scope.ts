import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Turn a client's selection request into the concrete bookmark ids a job owns.
 *
 * Ids coming from the browser are never trusted: every path re-reads the rows
 * through the caller's RLS-scoped client and keeps only what came back. That
 * also means a stale selection silently shrinks instead of failing.
 */

/** Hard ceiling on one job, so a runaway selection cannot burn credits. */
export const MAX_JOB_BOOKMARKS = 300;

export class EmptyScopeError extends Error {
  constructor(message = "There are no bookmarks in that selection yet.") {
    super(message);
    this.name = "EmptyScopeError";
  }
}

export interface ScopeRequest {
  bookmarkIds?: string[] | undefined;
  folderId?: string | null | undefined;
  view?: string | undefined;
}

export interface ResolvedScope {
  ids: string[];
  /** What the user chose, stored on the job for auditability. */
  scope: Record<string, string | null>;
}

export async function resolveJobScope(args: {
  supabase: SupabaseClient;
  userId: string;
  request: ScopeRequest;
}): Promise<ResolvedScope> {
  const { supabase, userId, request } = args;

  if (request.bookmarkIds && request.bookmarkIds.length > 0) {
    const unique = [...new Set(request.bookmarkIds)];
    const { data, error } = await supabase
      .from("bookmarks")
      .select("id")
      .in("id", unique)
      .eq("user_id", userId)
      .limit(MAX_JOB_BOOKMARKS);

    if (error) throw new Error(`Could not load the selection: ${error.message}`);

    const owned = new Set((data ?? []).map((row: { id: string }) => row.id));
    const ids = unique.filter((id) => owned.has(id)).slice(0, MAX_JOB_BOOKMARKS);
    if (ids.length === 0) throw new EmptyScopeError();

    return { ids, scope: { type: "selection" } };
  }

  let query = supabase
    .from("bookmarks")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(MAX_JOB_BOOKMARKS);

  const view = request.view ?? (request.folderId ? "folder" : "inbox");

  if (request.folderId) {
    query = query.eq("folder_id", request.folderId);
  } else if (view === "inbox") {
    query = query.eq("is_archived", false).is("folder_id", null);
  } else if (view === "unread") {
    query = query.eq("is_archived", false).eq("is_read", false);
  } else if (view === "links") {
    query = query.eq("is_archived", false).eq("has_links", true);
  } else if (view === "archived") {
    query = query.eq("is_archived", true);
  } else {
    query = query.eq("is_archived", false);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Could not load the selection: ${error.message}`);

  const ids = ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
  if (ids.length === 0) throw new EmptyScopeError();

  return {
    ids,
    scope: {
      type: request.folderId ? "folder" : "view",
      folderId: request.folderId ?? null,
      view,
    },
  };
}
