import { buildPreview } from "@/lib/ai/jobs/preview";
import { stepBatches, totalStepCount } from "@/lib/ai/jobs/progress";
import type { ResolvedPlan, ResolvedTag } from "@/lib/ai/plan";
import type { JobPreview, JobUndo, UndoBookmark } from "@/lib/ai/jobs/types";
import { addPhase, emptyTelemetry, finishTelemetry } from "@/lib/ai/telemetry";
import {
  cancelCheckStep,
  failJobStep,
  finalizeStep,
  loadJobStep,
  materializeStep,
  planStep,
  routeStep,
  tagStep,
  type LoadedJob,
} from "@/workflows/steps/organize";

/**
 * Auto-sort / auto-tag, as a durable Vercel Workflow.
 *
 * Auto-sort: plan (one model call) → materialise folders → route N batches
 * (Jev) → finalise.
 * Auto-tag:  tag N batches (one call each) → finalise. There is no plan step:
 * each batch call proposes the tags and assigns them.
 *
 * Each arrow is a step, so a deployment, a crash or a timeout resumes from the
 * last completed batch instead of starting over. The workflow body is
 * deterministic: it only does arithmetic on what steps returned — bookmark ids,
 * preview counts, undo records and phase timings — and awaits steps. Everything
 * with I/O lives in `steps/organize.ts`.
 */

/** Ending with no taxonomy to show; `finalizeStep` writes the real message. */
const NO_PLAN: ResolvedPlan = { summary: "", folders: [], tags: [] };

const EMPTY_UNDO: JobUndo = { bookmarks: [], folderIds: [], tagIds: [], tagLinks: [] };

/**
 * The Workflow runtime wraps a failed step in a `FatalError` whose own message is
 * generic ("The run failed."); the useful text is further down the cause chain.
 */
function describeError(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;

  for (let depth = 0; depth < 4; depth += 1) {
    if (!(current instanceof Error)) break;
    if (current.message) messages.push(current.message);
    current = (current as { cause?: unknown }).cause;
  }

  const mostSpecific = messages.at(-1);
  return mostSpecific && mostSpecific.length > 0 ? mostSpecific : "The run failed.";
}

/** Merge one batch's undo record into the run's. */
function mergeUndo(target: JobUndo, source: JobUndo): JobUndo {
  return {
    bookmarks: [...target.bookmarks, ...source.bookmarks],
    folderIds: [...target.folderIds, ...source.folderIds],
    tagIds: [...new Set([...target.tagIds, ...source.tagIds])],
    tagLinks: [...target.tagLinks, ...source.tagLinks],
  };
}

/**
 * Merge a batch's folder counts into the preview.
 *
 * Keyed by folder id, then mapped back to names at the end: the plan is the only
 * place a preview folder's display name exists.
 */
function mergeFolderCounts(
  counts: Record<string, number>,
  batch: Record<string, number>,
): Record<string, number> {
  const next = { ...counts };
  for (const [folderId, count] of Object.entries(batch)) {
    next[folderId] = (next[folderId] ?? 0) + count;
  }
  return next;
}

function mergeTagCounts(
  counts: Record<string, number>,
  batch: Record<string, number>,
): Record<string, number> {
  const next = { ...counts };
  for (const [name, count] of Object.entries(batch)) {
    next[name] = (next[name] ?? 0) + count;
  }
  return next;
}

export async function autoOrganizeWorkflow(jobId: string): Promise<{ ok: boolean; processed: number }> {
  "use workflow";

  const job = await loadJobStep(jobId);
  if (!job) return { ok: false, processed: 0 };

  const totalSteps = totalStepCount(job.kind, job.ids.length);

  /** Both "nothing to do" and "stopped before any work" end with zero items. */
  const stopBeforeWork = async (canceled: boolean) => {
    await finalizeStep({
      job,
      plan: NO_PLAN,
      processed: 0,
      foldersCreated: 0,
      tagsCreated: 0,
      tagLinks: 0,
      canceled,
      totalSteps,
      telemetry: finishTelemetry(emptyTelemetry(job.startedAt), new Date().toISOString()),
      undo: EMPTY_UNDO,
      preview: null,
      approvedPlan: null,
    });
    return { ok: !canceled, processed: 0 };
  };

  if (job.ids.length === 0) return stopBeforeWork(false);
  // Canceled while it sat in the queue — do not spend a single model call.
  if (await cancelCheckStep(jobId)) return stopBeforeWork(true);

  try {
    if (job.kind === "auto-tag") {
      return await runAutoTag(job, totalSteps);
    }
    return await runAutoSort(job, totalSteps);
  } catch (error) {
    await failJobStep(job, describeError(error));
    // Rethrowing marks the run as failed in the Workflow dashboard as well.
    throw error;
  }
}

/** One batched pass per 24 bookmarks: propose the tags and apply them. */
async function runAutoTag(
  job: LoadedJob,
  totalSteps: number,
): Promise<{ ok: boolean; processed: number }> {
  let processed = 0;
  let tagLinks = 0;
  let tagsCreated = 0;
  let canceled = false;
  let telemetry = emptyTelemetry(job.startedAt);
  let undo = EMPTY_UNDO;
  let tagCounts: Record<string, number> = {};
  const samples: JobPreview["samples"] = [];
  const tags = new Map<string, ResolvedTag>();

  for (const [index, ids] of stepBatches(job.ids).entries()) {
    const result = await tagStep({
      job,
      ids,
      stepIndex: index,
      totalSteps,
      processedSoFar: processed,
    });

    telemetry = addPhase(telemetry, result.timing.phase, result.timing.ms, result.timing.calls);

    if (result.canceled) {
      canceled = true;
      break;
    }

    processed += result.processed;
    tagLinks += result.tagLinks;
    tagsCreated += result.tagsCreated;
    undo = mergeUndo(undo, result.undo);
    tagCounts = mergeTagCounts(tagCounts, result.tagCounts);
    if (samples.length < 5) samples.push(...result.samples.slice(0, 5 - samples.length));
    for (const tag of result.tags) tags.set(tag.slug, tag);
  }

  const preview = job.dryRun
    ? buildPreview({
        kind: "auto-tag",
        bookmarks: job.ids.length,
        plan: { summary: "", folders: [], tags: [] },
        folderCounts: {},
        existingFolderIds: [],
        tagCounts,
        samples,
      })
    : null;

  await finalizeStep({
    job,
    plan: { summary: "", folders: [], tags: [...tags.values()] },
    processed,
    foldersCreated: 0,
    tagsCreated,
    tagLinks,
    canceled,
    totalSteps,
    telemetry: finishTelemetry(telemetry, new Date().toISOString()),
    undo,
    preview,
    // Auto-tag has no plan step: each batch proposes and assigns its own tags.
    approvedPlan: null,
  });

  return { ok: true, processed };
}

/** Plan once, create the folders, then file each batch into them. */
async function runAutoSort(
  job: LoadedJob,
  totalSteps: number,
): Promise<{ ok: boolean; processed: number }> {
  let telemetry = emptyTelemetry(job.startedAt);

  const planned = await planStep({ job, totalSteps });
  if (planned) {
    telemetry = addPhase(telemetry, planned.timing.phase, planned.timing.ms, planned.timing.calls);
  }

  if (!planned) {
    await failJobStep(job, "The planner returned no plan.");
    return { ok: false, processed: 0 };
  }

  // Canceled during planning (the slow step): stop before writing folders.
  if (await cancelCheckStep(job.jobId)) {
    await finalizeStep({
      job,
      plan: NO_PLAN,
      processed: 0,
      foldersCreated: 0,
      tagsCreated: 0,
      tagLinks: 0,
      canceled: true,
      totalSteps,
      telemetry: finishTelemetry(telemetry, new Date().toISOString()),
      undo: EMPTY_UNDO,
      preview: null,
      approvedPlan: null,
    });
    return { ok: false, processed: 0 };
  }

  const materialized = await materializeStep({ job, planned, totalSteps });
  const plan = materialized.plan;

  let processed = 0;
  let canceled = false;
  let counters: Record<string, number> = {};
  let folderCounts: Record<string, number> = {};
  let undo: JobUndo = { ...EMPTY_UNDO, folderIds: materialized.folderIds };
  const samples: JobPreview["samples"] = [];

  for (const [index, ids] of stepBatches(job.ids).entries()) {
    const result = await routeStep({
      job,
      plan,
      ids,
      counters,
      stepIndex: index + 2,
      totalSteps,
      processedSoFar: processed,
    });

    telemetry = addPhase(telemetry, result.timing.phase, result.timing.ms, result.timing.calls);

    if (result.canceled) {
      canceled = true;
      break;
    }

    processed += result.processed;
    counters = result.counters;
    folderCounts = mergeFolderCounts(folderCounts, result.byFolder);
    undo = mergeUndo(undo, {
      bookmarks: result.undo as UndoBookmark[],
      folderIds: [],
      tagIds: [],
      tagLinks: [],
    });
    if (samples.length < 5) samples.push(...result.samples.slice(0, 5 - samples.length));
  }

  const preview = job.dryRun
    ? buildPreview({
        kind: "auto-sort",
        bookmarks: job.ids.length,
        plan,
        folderCounts,
        existingFolderIds: materialized.existingFolderIds,
        tagCounts: {},
        samples,
      })
    : null;

  await finalizeStep({
    job,
    plan,
    processed,
    foldersCreated: materialized.foldersCreated,
    tagsCreated: 0,
    tagLinks: 0,
    canceled,
    totalSteps,
    telemetry: finishTelemetry(telemetry, new Date().toISOString()),
    undo,
    preview,
    // A preview stores the plan it showed, so Apply can run exactly that plan
    // instead of paying for a second planning turn that could invent folders.
    approvedPlan: job.dryRun ? planned.plan : null,
  });

  return { ok: true, processed };
}

