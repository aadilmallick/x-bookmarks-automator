import type { JobPreview } from "@/lib/ai/jobs/types";
import type { ResolvedPlan } from "@/lib/ai/plan";

/**
 * The card's view of a dry run.
 *
 * Pure, and separate from the workflow, because both numbers it shows were once
 * wrong for the same reason — they were inferred instead of reported:
 *
 *   - **existing** comes from `materializeStep`'s explicit `existingFolderIds`.
 *     The old check asked "did this run create it?", and a dry run creates
 *     nothing, so every folder looked pre-existing.
 *   - **count** is looked up by the id routing used. A folder that does not exist
 *     yet keeps the `preview:<slug>` placeholder id the dry-run plan gave it, so
 *     the counts keyed by that id resolve without a second name lookup.
 */
export function buildPreview(args: {
  kind: JobPreview["kind"];
  bookmarks: number;
  plan: ResolvedPlan;
  /** folder id (or `inbox`) → how many bookmarks would land there. */
  folderCounts: Record<string, number>;
  /** Ids of folders that already exist; a planned new folder is not one. */
  existingFolderIds: readonly string[];
  /** tag name → how many bookmarks would receive it. */
  tagCounts: Record<string, number>;
  samples: JobPreview["samples"];
}): JobPreview {
  const { kind, bookmarks, plan, folderCounts, existingFolderIds, tagCounts, samples } = args;
  const existing = new Set(existingFolderIds);

  return {
    kind,
    bookmarks,
    folders: plan.folders.map((folder) => ({
      name: folder.name,
      existing: existing.has(folder.id),
      count: folderCounts[folder.id] ?? 0,
    })),
    tags: Object.entries(tagCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    // `routeStep` and `tagStep` already resolve a folder to its display name.
    samples,
  };
}
