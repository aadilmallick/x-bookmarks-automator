import { randomUUID } from "node:crypto";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Brief } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DOC_EXPORTS_BUCKET = "doc-exports";

export interface SaveBriefArgs {
  supabase: SupabaseClient;
  userId: string;
  title: string;
  contentMd: string;
  folderId?: string | null;
  bookmarkCount?: number;
}

/**
 * Save a generated brief.
 *
 * The Markdown is written to the private `doc-exports` bucket under
 * `{userId}/{briefId}.md` and the row records that path. If the upload fails the
 * row is still created with the full content inline, so the brief is never lost.
 */
export async function saveBrief({
  supabase,
  userId,
  title,
  contentMd,
  folderId,
  bookmarkCount = 0,
}: SaveBriefArgs): Promise<Brief> {
  const id = randomUUID();
  const storagePath = `${userId}/${id}.md`;

  let stored: string | null = storagePath;
  try {
    const { error } = await getAdminSupabase()
      .storage.from(DOC_EXPORTS_BUCKET)
      .upload(storagePath, contentMd, { contentType: "text/markdown; charset=utf-8", upsert: true });
    if (error) stored = null;
  } catch {
    stored = null;
  }

  const { data, error } = await supabase
    .from("briefs")
    .insert({
      id,
      user_id: userId,
      title: title.slice(0, 120),
      content_md: contentMd,
      folder_id: folderId ?? null,
      bookmark_count: bookmarkCount,
      storage_path: stored,
    })
    .select("*")
    .single<Brief>();

  if (error || !data) {
    throw new Error(`Could not save the brief: ${error?.message ?? "unknown error"}`);
  }

  return data;
}

/** Remove a saved brief and its stored Markdown. */
export async function deleteBrief(args: {
  supabase: SupabaseClient;
  userId: string;
  briefId: string;
}): Promise<boolean> {
  const { supabase, userId, briefId } = args;

  const { data: existing } = await supabase
    .from("briefs")
    .select("id, storage_path")
    .eq("id", briefId)
    .eq("user_id", userId)
    .maybeSingle<{ id: string; storage_path: string | null }>();

  if (!existing) return false;

  const { error } = await supabase.from("briefs").delete().eq("id", briefId).eq("user_id", userId);
  if (error) throw new Error(`Could not delete the brief: ${error.message}`);

  if (existing.storage_path) {
    try {
      await getAdminSupabase().storage.from(DOC_EXPORTS_BUCKET).remove([existing.storage_path]);
    } catch {
      // Orphaned object cleanup is best-effort.
    }
  }

  return true;
}
