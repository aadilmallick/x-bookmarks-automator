import "server-only";

import { getAdminSupabase } from "@/lib/supabase/admin";
import { appendEvent, getJobForUser, getJobWithUndo, updateJob } from "@/lib/ai/jobs/store";
import {
  isJobUndo,
  isTerminalStatus,
  readJobResult,
  restorePatch,
} from "@/lib/ai/jobs/types";
import type { Json } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Undo one AI run.
 *
 * Every real run records the previous state of what it touched (`ai_jobs.undo`)
 * before touching it. Undo replays that record backwards:
 *
 *   1. bookmark columns are restored to their captured values;
 *   2. tag links the run added are removed;
 *   3. tags the run created are deleted if nothing uses them any more;
 *   4. folders the run created are deleted if they are still empty.
 *
 * Steps 3 and 4 only delete when the object is unused, because the user may have
 * filed something into a new folder in the meantime — their work wins over a
 * tidy undo. The whole operation is bounded by the job's own 300-bookmark cap.
 */

export class UndoUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UndoUnavailableError";
  }
}

export interface UndoSummary {
  bookmarks: number;
  tagLinks: number;
  tagsDeleted: number;
  foldersDeleted: number;
  undoneAt: string;
}

export async function undoJobForUser(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
): Promise<UndoSummary | null> {
  // RLS proves the caller owns the job; the undo blob is then read with the
  // service role, because it is never part of the browser's snapshot.
  const owned = await getJobForUser(supabase, userId, jobId);
  if (!owned) return null;
  if (!isTerminalStatus(owned.status)) {
    throw new UndoUnavailableError("Wait for the run to finish before undoing it.");
  }

  const job = await getJobWithUndo(jobId);
  if (!job || job.user_id !== userId) return null;

  const result = readJobResult(job);
  if (result.undoneAt) throw new UndoUnavailableError("This run was already undone.");
  if (!isJobUndo(job.undo)) {
    throw new UndoUnavailableError("This run has nothing to undo.");
  }

  const undo = job.undo;
  const admin = getAdminSupabase();

  let restored = 0;
  for (const entry of undo.bookmarks) {
    const { error } = await admin
      .from("bookmarks")
      .update(restorePatch(entry))
      .eq("id", entry.id)
      .eq("user_id", userId);
    if (!error) restored += 1;
  }

  // Group by tag so one delete covers every bookmark that received it.
  let tagLinks = 0;
  const linksByTag = new Map<string, string[]>();
  for (const link of undo.tagLinks) {
    const bucket = linksByTag.get(link.tagId) ?? [];
    bucket.push(link.bookmarkId);
    linksByTag.set(link.tagId, bucket);
  }
  for (const [tagId, bookmarkIds] of linksByTag) {
    const { error } = await admin
      .from("bookmark_tags")
      .delete()
      .eq("tag_id", tagId)
      .in("bookmark_id", bookmarkIds);
    if (!error) tagLinks += bookmarkIds.length;
  }

  let tagsDeleted = 0;
  for (const tagId of undo.tagIds) {
    const { count } = await admin
      .from("bookmark_tags")
      .select("tag_id", { count: "exact", head: true })
      .eq("tag_id", tagId);
    if ((count ?? 0) > 0) continue;

    const { error } = await admin.from("tags").delete().eq("id", tagId).eq("user_id", userId);
    if (!error) tagsDeleted += 1;
  }

  let foldersDeleted = 0;
  for (const folderId of undo.folderIds) {
    const { count } = await admin
      .from("bookmarks")
      .select("id", { count: "exact", head: true })
      .eq("folder_id", folderId)
      .eq("user_id", userId);
    if ((count ?? 0) > 0) continue;

    const { error } = await admin.from("folders").delete().eq("id", folderId).eq("user_id", userId);
    if (!error) foldersDeleted += 1;
  }

  const undoneAt = new Date().toISOString();
  await updateJob(jobId, {
    result: { ...(result as Record<string, unknown>), undoneAt } as unknown as Json,
    message: `Undone: ${restored} bookmark${restored === 1 ? "" : "s"} restored`,
  });
  await appendEvent({
    jobId,
    userId,
    kind: "warn",
    label: "Run undone",
    detail: `${restored} bookmarks restored · ${tagLinks} tag links removed`,
  });

  return { bookmarks: restored, tagLinks, tagsDeleted, foldersDeleted, undoneAt };
}
