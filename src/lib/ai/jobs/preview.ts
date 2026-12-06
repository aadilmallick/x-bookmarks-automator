import { readJobResult, type AiJob, type JobPreview } from "@/lib/ai/jobs/types";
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

/**
 * How long a preview stays applicable, in hours.
 *
 * A preview is a promise about a specific vault state: it replays its own
 * decisions without re-reading the bookmark text, so applying a week-old one
 * would confidently undo filing the user did by hand in the meantime. A day is
 * long enough to finish reading the card and short enough that the vault is
 * recognisably the one that was previewed.
 */
export const PREVIEW_MAX_AGE_HOURS = 24;

/** When a preview was applied, or null. Written by `applyPreviewForUser`. */
export function previewAppliedAt(
  job: Pick<AiJob, "result"> | null | undefined,
): string | null {
  const appliedAt = (readJobResult(job) as { appliedAt?: unknown }).appliedAt;
  return typeof appliedAt === "string" && appliedAt.length > 0 ? appliedAt : null;
}

/**
 * Age of a preview in hours, measured from when it finished.
 *
 * `finished_at` is the honest stamp — a preview that sat queued for a minute is
 * not a minute older in meaning. A missing or unparsable stamp returns null
 * rather than inventing an age, and a clock skew that puts the preview in the
 * future reads as brand new.
 */
export function previewAgeHours(
  job: Pick<AiJob, "finished_at" | "created_at"> | null | undefined,
  now: number = Date.now(),
): number | null {
  const stamp = job?.finished_at ?? job?.created_at ?? null;
  if (!stamp) return null;

  const finishedAt = Date.parse(stamp);
  if (!Number.isFinite(finishedAt)) return null;

  return Math.max(0, (now - finishedAt) / 3_600_000);
}

/**
 * Whether a preview is too old to apply.
 *
 * No usable timestamp counts as fresh: the job row is the only record of the
 * preview, so refusing it over an unreadable clock would strand work the user
 * already paid for.
 */
export function previewIsStale(
  job: Pick<AiJob, "finished_at" | "created_at"> | null | undefined,
  now: number = Date.now(),
  maxAgeHours: number = PREVIEW_MAX_AGE_HOURS,
): boolean {
  const age = previewAgeHours(job, now);
  return age !== null && age > maxAgeHours;
}

/**
 * The newest preview worth showing again after a reload or a Dismiss.
 *
 * The card is the only place Apply exists, so a preview that finished while the
 * tab was closed would otherwise be unreachable — paid for, then lost. This
 * picks the one to bring back, and is deliberately conservative about what
 * qualifies:
 *
 *   - only a **succeeded dry run** that stored a preview blob (a failed or
 *     canceled preview is half an answer, and a real run has nothing to apply);
 *   - one that still knows **which bookmarks** it decided for, because that is
 *     what Apply replays;
 *   - not **undone** and not already **applied**, so a resumed card can never
 *     queue the same work a second time;
 *   - not **stale**, because an Apply button whose only outcome is a 409 is a
 *     trap rather than a convenience.
 *
 * Client-safe and pure, so the browser can pick without a second endpoint and
 * the selection can be tested without a database.
 */
export function pickResumablePreview(
  jobs: readonly AiJob[] | null | undefined,
  now: number = Date.now(),
): AiJob | null {
  let newest: AiJob | null = null;

  for (const job of jobs ?? []) {
    if (!job || !job.dry_run) continue;
    if (job.status !== "succeeded") continue;

    const result = readJobResult(job);
    if (!result.preview) continue;
    // A row written while `finalizeStep` still replaced the blob has a preview but
    // no ids, so its Apply can only answer "no bookmarks to apply". Same reason a
    // stale preview is skipped: never offer a button whose only outcome is a 409.
    if (!Array.isArray(result.bookmarkIds) || result.bookmarkIds.length === 0) continue;
    if (result.undoneAt) continue;
    if (previewAppliedAt(job)) continue;
    if (previewIsStale(job, now)) continue;

    if (!newest || Date.parse(job.created_at) > Date.parse(newest.created_at)) {
      newest = job;
    }
  }

  return newest;
}
