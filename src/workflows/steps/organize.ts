import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  bookmarkDigest,
  coercePlan,
  FOLDER_COLORS,
  type ExistingFolder,
  type OrganizePlan,
  type ResolvedPlan,
  type ResolvedTag,
} from "@/lib/ai/plan";
import { buildOrganizePlan, ensureFolder } from "@/lib/ai/planner";
import { routeBookmarkBatch } from "@/lib/ai/decision";
import { tagBookmarkBatch } from "@/lib/ai/tagger";
import { describeResult } from "@/lib/ai/routing";
import {
  appendEvent,
  beginStep,
  getJobAdmin,
  isJobCanceled,
  updateJob,
  type StepProgress,
} from "@/lib/ai/jobs/store";
import { curriculumOrder, progressPercent, seedRanks, stepLabel } from "@/lib/ai/jobs/progress";
import {
  readAssignments,
  replayTargets,
  splitReplay,
  type ReplayTarget,
} from "@/lib/ai/jobs/assignments";
import { evaluateTagRun, tagBatchMetrics } from "@/lib/ai/eval";
import { readJobResult } from "@/lib/ai/jobs/types";
import type {
  JobPreview,
  JobResult,
  JobUndo,
  PreviewAssignment,
  UndoBookmark,
} from "@/lib/ai/jobs/types";
import { sumTokens, type PhaseTiming, type RunTelemetry } from "@/lib/ai/telemetry";
import { normalizeTag, safeSlug, slugToLabel } from "@/lib/slug";
import type { Bookmark, Json } from "@/lib/types";

/**
 * Durable steps for the two AI organization runs.
 *
 * Auto-sort: plan (one model call) → materialise folders → route batches (Jev).
 * Auto-tag:  one batched pass per 24 bookmarks that proposes and assigns tags.
 *
 * Rules that keep these steps safe to retry:
 *   - Every write is idempotent (folder/tag creation resolves by slug first,
 *     tag links upsert with `ignoreDuplicates`).
 *   - A step reports progress to Postgres before doing work, so a crash still
 *     leaves the user a visible "which step" answer.
 *   - Cancellation is a database flag read at the top of every step.
 *
 * Three cross-cutting behaviours are implemented here rather than in a wrapper:
 *   - **Dry run.** With `job.dryRun`, every write is skipped and the step instead
 *     reports what it *would* have done (folders, counts, tags, samples).
 *   - **Undo.** A real run captures the previous value of every row it changes
 *     and hands the record to `finalizeStep`, which stores it on the job.
 *   - **Telemetry.** Each step measures its own model phase and returns it; the
 *     workflow adds them up, so the summary costs no extra reads.
 */

/** The job as a running step sees it, plus the ids it will process. */
export interface LoadedJob extends StepProgress {
  ids: string[];
  instruction: string | null;
  /** Compute-only: no bookmark, folder or tag is written. */
  dryRun: boolean;
  /**
   * A plan the user already approved, carried by an apply of a preview.
   *
   * When present, planning is skipped: the run must create the folders the
   * preview showed, not whatever a second planning turn invents.
   */
  plan: OrganizePlan | null;
  /**
   * The per-bookmark decisions the preview made, carried by its apply.
   *
   * Present only alongside `plan` (an apply of a complete preview). Routing then
   * replays them instead of deciding again: no model call, and the folders,
   * counts and samples stay the ones the user approved.
   */
  assignments: PreviewAssignment[] | null;
  /**
   * The three things a finished job must still remember.
   *
   * `createJob` writes them on the row and `finalizeStep` merges them back under
   * its own counts. Losing them made every finished preview unapplicable
   * (`applyPreviewForUser` reads the ids and the scope) and every replay
   * chargeable twice (`sumUsage` reads `chargedItems`, else falls back to
   * `total_items`).
   *
   * Deliberately **not** carried: the approved plan and the per-bookmark
   * assignments. Nothing reads them after the run, and they are the bulk of the
   * row the card polls (1.4 KB + 0.7 KB for six bookmarks, so tens of KB at 400).
   */
  carried: Pick<JobResult, "bookmarkIds" | "scope" | "chargedItems">;
  startedAt: string;
}

export interface PlannedJob {
  plan: OrganizePlan;
  /** How long the planning turn took and how many calls it made. */
  timing: PhaseTiming;
}

export interface MaterializedPlan {
  plan: ResolvedPlan;
  foldersCreated: number;
  /** Ids of folders this step actually created (empty during a dry run). */
  folderIds: string[];
  /**
   * Ids of folders that already existed before this step.
   *
   * Reported rather than inferred: a dry run creates nothing, so "what this run
   * created" cannot tell a preview which folders are new.
   */
  existingFolderIds: string[];
  /**
   * Where each folder+level's numbering already stands (see `seedRanks`).
   *
   * Empty for a dry run: it writes no `ai_order`, and its apply seeds its own
   * counters once the folders are real.
   */
  seedCounters: Record<string, number>;
}

export interface RoutedStepResult {
  canceled: boolean;
  processed: number;
  /** What each processed bookmark was filed into, in decision order. */
  assignments: PreviewAssignment[];
  /** `${folderId}:${level}` → how many bookmarks are already ordered there. */
  counters: Record<string, number>;
  /** folder id (or `inbox`) → how many this batch filed there. */
  byFolder: Record<string, number>;
  undo: UndoBookmark[];
  samples: Array<{ bookmarkId: string; folder: string | null; tags: string[] }>;
  timing: PhaseTiming;
}

export interface TagStepResult {
  canceled: boolean;
  processed: number;
  tagLinks: number;
  tagsCreated: number;
  /** Tags this batch used, so the run can report what it created. */
  tags: ResolvedTag[];
  /** Tag name → how many bookmarks this batch gave it. */
  tagCounts: Record<string, number>;
  /** What the batch scored against `DEFAULT_TAG_THRESHOLDS`; empty when healthy. */
  evalFailures: string[];
  undo: JobUndo;
  samples: Array<{ bookmarkId: string; folder: string | null; tags: string[] }>;
  timing: PhaseTiming;
}

const BOOKMARK_FIELDS =
  "id, author_handle, full_text, external_urls, folder_id, ai_level, ai_order, ai_confidence";
type RouteRow = Pick<
  Bookmark,
  "id" | "author_handle" | "full_text" | "external_urls" | "folder_id"
> & {
  ai_level: number | null;
  ai_order: number | null;
  ai_confidence: number | null;
};

/** Preview samples shown on the card: enough to recognise the plan. */
const PREVIEW_SAMPLES = 5;

function elapsed(startedAt: number): number {
  return Math.max(0, Math.round(Date.now() - startedAt));
}

export async function loadJobStep(jobId: string): Promise<LoadedJob | null> {
  "use step";

  const job = await getJobAdmin(jobId);
  if (!job) return null;

  const stored = readJobResult(job);
  const ids = Array.isArray(stored.bookmarkIds) ? stored.bookmarkIds : [];
  // Re-validated on the way out, so a stored blob can never reach a write
  // unchecked — and an unusable one degrades to a fresh planning turn.
  const plan = stored.plan ? coercePlan(stored.plan) : null;
  // Replay needs the approved plan too: the decisions name folders by slug, and
  // only that plan says which folders the apply is supposed to have.
  const assignments = plan && stored.assignments ? readAssignments(stored.assignments) : null;
  const startedAt = new Date().toISOString();

  await updateJob(jobId, {
    status: "running",
    started_at: startedAt,
    message: job.dry_run ? "Previewing — nothing will be changed" : "Starting",
  });
  await appendEvent({
    jobId,
    userId: job.user_id,
    kind: "step",
    label: job.dry_run ? "Preview started" : "Run started",
    detail: `${ids.length} bookmark${ids.length === 1 ? "" : "s"} queued`,
  });

  return {
    jobId,
    userId: job.user_id,
    kind: job.kind,
    totalItems: ids.length,
    ids,
    instruction: stored.scope?.instruction ?? null,
    dryRun: job.dry_run,
    plan,
    assignments,
    carried: {
      bookmarkIds: ids,
      scope: stored.scope ?? null,
      chargedItems: stored.chargedItems,
    },
    startedAt,
  };
}

/**
 * A cancellation probe between steps.
 *
 * A step rather than a plain call because the answer must be a checkpoint: after
 * a resume the workflow re-reads the flag from Postgres instead of replaying a
 * cached `false`.
 */
export async function cancelCheckStep(jobId: string): Promise<boolean> {
  "use step";
  return isJobCanceled(jobId);
}

export async function planStep(args: {
  job: LoadedJob;
  totalSteps: number;
}): Promise<PlannedJob | null> {
  "use step";

  const { job, totalSteps } = args;
  const admin = getAdminSupabase();

  await beginStep(job, {
    step: "plan",
    stepIndex: 0,
    totalSteps,
    message: job.plan ? "Reusing the plan you approved" : "Reading your folders and bookmarks",
  });

  // Applying a preview reuses the plan that preview showed. Planning again would
  // spend a model call and could create folders the user never approved, so what
  // they approved is what runs.
  if (job.plan) {
    if (job.plan.folders.length === 0) {
      throw new Error("The approved plan has no folder themes to sort into. Nothing was changed.");
    }
    await appendEvent({
      jobId: job.jobId,
      userId: job.userId,
      kind: "step",
      label: "Using the approved plan",
      detail: job.plan.summary,
    });
    return { plan: job.plan, timing: { phase: "plan", ms: 0, calls: 0 } };
  }

  const [bookmarksResult, foldersResult] = await Promise.all([
    admin.from("bookmarks").select("id, author_handle, full_text, external_urls, folder_id").in("id", job.ids).eq("user_id", job.userId),
    admin.from("folders").select("id, name, slug, ai_description").eq("user_id", job.userId),
  ]);

  const bookmarks = (bookmarksResult.data ?? []) as Array<
    Pick<Bookmark, "id" | "author_handle" | "full_text" | "external_urls" | "folder_id">
  >;
  if (bookmarks.length === 0) {
    throw new Error("None of the selected bookmarks are available to organize.");
  }

  const planningStartedAt = Date.now();
  const proposal = await buildOrganizePlan({
    folders: (foldersResult.data ?? []) as ExistingFolder[],
    bookmarks,
    instruction: job.instruction,
  });
  const timing: PhaseTiming = {
    phase: "plan",
    ms: elapsed(planningStartedAt),
    calls: proposal ? 1 : 0,
    ...(proposal?.tokens ? { tokens: proposal.tokens } : {}),
  };

  if (!proposal) {
    throw new Error("The planner could not produce a plan. Nothing was changed.");
  }
  const plan = proposal.plan;

  // A sort with no destination folder would silently do nothing.
  if (plan.folders.length === 0) {
    throw new Error("The planner found no folder themes to sort into. Nothing was changed.");
  }

  await appendEvent({
    jobId: job.jobId,
    userId: job.userId,
    kind: "result",
    label: "Plan ready",
    detail: plan.summary,
  });

  return { plan, timing };
}

/**
 * Make the planned folders exist — or, in a dry run, discover which of them
 * already do.
 *
 * The dry-run branch is the reason this step is separate from planning: it
 * answers "how many folders would this create" without creating one, and gives
 * routing a resolvable id for a folder that does not exist yet.
 */
export async function materializeStep(args: {
  job: LoadedJob;
  planned: PlannedJob;
  totalSteps: number;
}): Promise<MaterializedPlan> {
  "use step";

  const { job, planned, totalSteps } = args;
  const admin = getAdminSupabase();

  await beginStep(job, {
    step: "materialise",
    stepIndex: 1,
    totalSteps,
    message: job.dryRun ? "Checking which folders would be created" : "Making sure every folder exists",
  });

  const folders: ResolvedPlan["folders"] = [];
  const folderIds: string[] = [];
  const existingFolderIds: string[] = [];
  let foldersCreated = 0;
  let seedCounters: Record<string, number> = {};

  if (job.dryRun) {
    const { data } = await admin
      .from("folders")
      .select("id, slug")
      .eq("user_id", job.userId);
    const bySlug = new Map(
      ((data ?? []) as Array<{ id: string; slug: string }>).map((row) => [row.slug, row.id]),
    );

    for (const folder of planned.plan.folders) {
      const slug = safeSlug(folder.name, "ai-folder");
      const existing = bySlug.get(slug);
      if (existing) existingFolderIds.push(existing);
      else foldersCreated += 1;
      folders.push({ id: existing ?? `preview:${slug}`, name: folder.name, slug });
    }
  } else {
    for (const [index, folder] of planned.plan.folders.entries()) {
      const ensured = await ensureFolder(admin, job.userId, {
        name: folder.name,
        description: folder.description,
        color: folder.color ?? FOLDER_COLORS[index % FOLDER_COLORS.length],
      });
      if (ensured.created) {
        foldersCreated += 1;
        folderIds.push(ensured.id);
      } else {
        existingFolderIds.push(ensured.id);
      }
      folders.push({ id: ensured.id, name: ensured.name, slug: safeSlug(ensured.name) });
    }

    // Continue each folder+level's numbering where it already stands: two runs
    // both counting from zero would tie, and the vault breaks ties by date.
    const { data: existingOrders } = await admin
      .from("bookmarks")
      .select("folder_id, ai_level, ai_order")
      .eq("user_id", job.userId)
      .in("folder_id", folders.map((folder) => folder.id))
      .not("ai_order", "is", null);
    seedCounters = seedRanks(
      (existingOrders ?? []) as Array<{
        folder_id: string | null;
        ai_level: number | null;
        ai_order: number | null;
      }>,
    );
  }

  await appendEvent({
    jobId: job.jobId,
    userId: job.userId,
    kind: "info",
    label: job.dryRun ? "Folders that would be created" : "Folders ready",
    detail: `${folders.length} folder${folders.length === 1 ? "" : "s"} · ${foldersCreated} new`,
  });

  // Auto-sort never writes tags; the plan may propose them, but they are ignored.
  return {
    plan: { summary: planned.plan.summary, folders, tags: [] },
    foldersCreated,
    folderIds,
    existingFolderIds,
    seedCounters,
  };
}

export async function routeStep(args: {
  job: LoadedJob;
  plan: ResolvedPlan;
  ids: string[];
  counters: Record<string, number>;
  stepIndex: number;
  totalSteps: number;
  processedSoFar: number;
  /** The preview's decisions to replay; `null` means "decide now". */
  assignments: readonly PreviewAssignment[] | null;
}): Promise<RoutedStepResult> {
  "use step";

  const { job, plan, ids, processedSoFar, stepIndex, totalSteps } = args;
  const admin = getAdminSupabase();
  const unchanged: RoutedStepResult = {
    canceled: false,
    processed: 0,
    assignments: [],
    counters: args.counters,
    byFolder: {},
    undo: [],
    samples: [],
    timing: { phase: "route", ms: 0, calls: 0 },
  };

  if (await isJobCanceled(job.jobId)) return { ...unchanged, canceled: true };

  const range = `${processedSoFar + 1}-${processedSoFar + ids.length}`;
  // A replay is per batch: only this batch's approved choices are applied, and
  // only the bookmarks the preview has no decision for are asked about again —
  // one lost decision must not make its apply pay for the whole selection.
  const split = args.assignments?.length
    ? splitReplay({ ids, assignments: args.assignments })
    : null;
  const replay =
    split && split.replayed.length > 0
      ? replayTargets({ assignments: split.replayed, folders: plan.folders })
      : null;
  const gaps = split ? split.missing : [...ids];

  await beginStep(job, {
    step: "route",
    stepIndex,
    totalSteps,
    message: !replay
      ? `Choosing a folder and curriculum rung for ${range}`
      : gaps.length === 0
        ? `Filing bookmarks ${range} exactly as previewed`
        : `Filing bookmarks ${range} as previewed · choosing ${gaps.length} it never decided`,
    processed: processedSoFar,
  });

  const { data, error } = await admin
    .from("bookmarks")
    .select(BOOKMARK_FIELDS)
    .in("id", ids)
    .eq("user_id", job.userId);

  if (error) throw new Error(`Could not load bookmarks: ${error.message}`);
  const rows = (data ?? []) as RouteRow[];
  if (rows.length === 0) {
    // An apply that cannot file anything must fail loudly: the alternative is a
    // green "Sorted 0 bookmarks" over folders the user expects to be full.
    if (replay) {
      throw new Error(
        "The bookmarks in this preview are no longer available, so none of the approved choices could be applied.",
      );
    }
    return unchanged;
  }

  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const folderNameById = new Map(plan.folders.map((folder) => [folder.id, folder.name]));
  const slugById = new Map(plan.folders.map((folder) => [folder.id, folder.slug]));

    /**
   * Where each bookmark goes: replayed from the preview, or decided now.
   *
   * Replayed choices come first and keep the preview's order, because that order
   * is what gave each bookmark its `ai_order` rung within a folder and level. A
   * gap the preview never decided is appended after them, so counts stay the
   * ones the user approved and only the gaps get fresh ranks.
   */
  let targets: ReplayTarget[] = [];
  let timing: PhaseTiming = { phase: "route", ms: 0, calls: 0 };

  if (replay) {
    if (replay.unresolvedFolders.length > 0 && stepIndex === 2) {
      // The approved plan has no such folder. Those bookmarks are left alone
      // rather than filed somewhere the user never approved.
      await appendEvent({
        jobId: job.jobId,
        userId: job.userId,
        kind: "warn",
        label: "Some approved choices were skipped",
        detail: `No folder matches: ${replay.unresolvedFolders.slice(0, 5).join(", ")}`,
      });
    }
    targets = replay.targets;
  }

  const gapIds = new Set(gaps);
  const gapRows = rows.filter((row) => gapIds.has(row.id));
  if (gapRows.length > 0) {
    const digest = bookmarkDigest(gapRows, [], { limit: gapRows.length, maxChars: 700 });
    const decisionStartedAt = Date.now();
    const routed = await routeBookmarkBatch({ bookmarks: digest, plan });
    const tokens = sumTokens(routed.map((item) => item.tokens));
    targets = [
      ...targets,
      ...routed.map((item) => ({
        bookmarkId: item.bookmarkId,
        folderId: item.assignment.folderId,
        level: item.assignment.level,
        confidence: item.assignment.confidence,
      })),
    ];
    timing = {
      phase: "route",
      ms: elapsed(decisionStartedAt),
      calls: routableCalls(digest.length, plan.folders.length),
      ...(tokens ? { tokens } : {}),
    };
  }

  const counters = { ...args.counters };
  const byFolder: Record<string, number> = {};
  const undo: UndoBookmark[] = [];
  const samples: RoutedStepResult["samples"] = [];
  const assignments: PreviewAssignment[] = [];
  let processed = 0;
  let skipped = 0;

  for (const target of targets) {
    const previous = rowsById.get(target.bookmarkId);
    // Gone since the preview, or a decision belonging to another batch: leave it
    // alone. Re-deciding it would be the model call an apply must not make.
    if (!previous) {
      skipped += 1;
      continue;
    }

    const level = target.level;
    const folderId = target.folderId;
    const folderKey = folderId ?? "inbox";
    const key = `${folderKey}:${level}`;
    const rank = counters[key] ?? 0;
    counters[key] = rank + 1;
    byFolder[folderKey] = (byFolder[folderKey] ?? 0) + 1;

    undo.push({
      id: previous.id,
      folder_id: previous.folder_id,
      ai_level: previous.ai_level,
      ai_order: previous.ai_order,
      ai_confidence: previous.ai_confidence,
    });
    if (samples.length < PREVIEW_SAMPLES) {
      samples.push({
        bookmarkId: target.bookmarkId,
        folder: folderId ? (folderNameById.get(folderId) ?? null) : null,
        tags: [],
      });
    }

    // Stored by name, not id: an apply resolves the slug against the ids its own
    // materialise step created.
    const folderSlug = folderId ? slugById.get(folderId) : null;
    if (!folderId || folderSlug) {
      assignments.push({
        bookmarkId: target.bookmarkId,
        folder: folderSlug ?? null,
        level,
        confidence: Number(target.confidence.toFixed(3)),
      });
    }

    // A dry run decides exactly the same thing and writes none of it.
    if (job.dryRun) {
      processed += 1;
      continue;
    }

    const { error: updateError } = await admin
      .from("bookmarks")
      .update({
        folder_id: folderId,
        ai_level: level,
        ai_order: curriculumOrder(level, rank),
        ai_confidence: Number(target.confidence.toFixed(3)),
      })
      .eq("id", target.bookmarkId)
      .eq("user_id", job.userId);

    if (updateError) {
      console.warn("[ai/route] update failed", target.bookmarkId, updateError.message);
      continue;
    }
    processed += 1;
  }

  // A replay that files nothing must fail loudly: the alternative is a green
  // "Sorted 0 bookmarks" over folders the user expects to be full.
  if (replay && targets.length > 0 && processed === 0) {
    throw new Error(
      "The bookmarks in this preview are no longer available, so none of the approved choices could be applied.",
    );
  }
  if (skipped > 0) console.warn("[ai/route] replay skipped", skipped, "decisions");

  await updateJob(job.jobId, {
    processed: processedSoFar + processed,
    progress: progressPercent({
      processed: processedSoFar + processed,
      totalItems: job.totalItems,
      stepIndex,
      totalSteps,
    }),
    message: job.dryRun
      ? `Previewed ${processedSoFar + processed} of ${job.totalItems}`
      : replay
        ? `Filed bookmarks ${range} as previewed`
        : `Processed ${processedSoFar + processed} of ${job.totalItems}`,
  });

  return { canceled: false, processed, assignments, counters, byFolder, undo, samples, timing };
}

/**
 * Auto-tag, one batch.
 *
 * The model call proposes the vocabulary *and* the assignments; any name the
 * vault does not have yet is created here. Both writes are idempotent, so a
 * retried step cannot duplicate a tag or a link, and a batch the model could not
 * answer is skipped instead of failing the run.
 */
export async function tagStep(args: {
  job: LoadedJob;
  ids: string[];
  stepIndex: number;
  totalSteps: number;
  processedSoFar: number;
}): Promise<TagStepResult> {
  "use step";

  const { job, ids, processedSoFar, stepIndex, totalSteps } = args;
  const admin = getAdminSupabase();
  const emptyUndo = (): JobUndo => ({ bookmarks: [], folderIds: [], tagIds: [], tagLinks: [] });
  const unchanged: TagStepResult = {
    canceled: false,
    processed: 0,
    tagLinks: 0,
    tagsCreated: 0,
    tags: [],
    tagCounts: {},
    evalFailures: [],
    undo: emptyUndo(),
    samples: [],
    timing: { phase: "tag", ms: 0, calls: 0 },
  };

  if (await isJobCanceled(job.jobId)) return { ...unchanged, canceled: true };

  const range = `${processedSoFar + 1}-${processedSoFar + ids.length}`;
  await beginStep(job, {
    step: "tag",
    stepIndex,
    totalSteps,
    message: job.dryRun ? `Previewing tags for bookmarks ${range}` : `Tagging bookmarks ${range}`,
    processed: processedSoFar,
  });

  const [bookmarksResult, tagsResult] = await Promise.all([
    admin.from("bookmarks").select("id, author_handle, full_text, external_urls, folder_id").in("id", ids).eq("user_id", job.userId),
    admin.from("tags").select("id, name, slug").eq("user_id", job.userId),
  ]);
  if (bookmarksResult.error) {
    throw new Error(`Could not load bookmarks: ${bookmarksResult.error.message}`);
  }

  const rows = (bookmarksResult.data ?? []) as Array<
    Pick<Bookmark, "id" | "author_handle" | "full_text" | "external_urls" | "folder_id">
  >;
  if (rows.length === 0) return unchanged;

  // The vocabulary includes tags created by earlier batches, which is what keeps
  // a run's tags consistent without a plan.
  const existing = (tagsResult.data ?? []) as ResolvedTag[];
  const vocabulary = existing.map((tag) => tag.name);
  const digest = bookmarkDigest(rows, [], { limit: rows.length, maxChars: 700 });
  const modelStartedAt = Date.now();
  const tagged = await tagBookmarkBatch({
    bookmarks: digest,
    vocabulary,
    instruction: job.instruction,
  });
  const timing: PhaseTiming = {
    phase: "tag",
    ms: elapsed(modelStartedAt),
    calls: rows.length > 0 ? 1 : 0,
    ...(tagged?.tokens ? { tokens: tagged.tokens } : {}),
  };

  const batch = tagged?.batch ?? null;
  if (!batch) {
    await appendEvent({
      jobId: job.jobId,
      userId: job.userId,
      kind: "warn",
      label: "Tag batch skipped",
      detail: `Bookmarks ${range} were left untagged`,
    });
    return { ...unchanged, timing };
  }

  // The eval ran only on a fixture before this: a live regression in coverage or
  // vocabulary sprawl was invisible until someone remembered to run the script.
  const evalFailures = evaluateTagRun(tagBatchMetrics(batch, digest, vocabulary));

  const slugsByBookmark = batch.assignments.map((assignment) => ({
    bookmarkId: assignment.bookmarkId,
    slugs: assignment.tagNames.map(normalizeTag).filter((slug) => slug.length > 0),
  }));
  const allSlugs = [...new Set(slugsByBookmark.flatMap((assignment) => assignment.slugs))];
  const samples = batch.assignments.slice(0, PREVIEW_SAMPLES).map((assignment) => ({
    bookmarkId: assignment.bookmarkId,
    folder: null,
    tags: assignment.tagNames,
  }));

  const tagCounts: Record<string, number> = {};
  for (const assignment of slugsByBookmark) {
    for (const slug of assignment.slugs) {
      const label = slugToLabel(slug);
      tagCounts[label] = (tagCounts[label] ?? 0) + 1;
    }
  }

  const tags: ResolvedTag[] = [];
  const undo = emptyUndo();
  let tagsCreated = 0;
  let tagLinks = 0;

  if (allSlugs.length > 0) {
    const existingSlugs = new Set(existing.map((tag) => tag.slug));
    tagsCreated = allSlugs.filter((slug) => !existingSlugs.has(slug)).length;

    if (job.dryRun) {
      // Nothing is created, so the vocabulary is reported by name only.
      tags.push(
        ...allSlugs.map((slug) => ({ id: `preview:${slug}`, name: slugToLabel(slug), slug })),
      );
      tagLinks = slugsByBookmark.reduce((sum, assignment) => sum + assignment.slugs.length, 0);
    } else {
      // Which links already exist, so undo removes only what this run added.
      const { data: priorLinks } = await admin
        .from("bookmark_tags")
        .select("bookmark_id, tag_id")
        .in("bookmark_id", ids);
      const prior = new Set(
        ((priorLinks ?? []) as Array<{ bookmark_id: string; tag_id: string }>).map(
          (link) => `${link.bookmark_id}:${link.tag_id}`,
        ),
      );

      const { data: upserted, error } = await admin
        .from("tags")
        .upsert(
          allSlugs.map((slug, index) => ({
            user_id: job.userId,
            name: slugToLabel(slug),
            slug,
            color: FOLDER_COLORS[index % FOLDER_COLORS.length],
          })),
          { onConflict: "user_id,slug" },
        )
        .select("id, name, slug");
      if (error) throw new Error(`Could not prepare tags: ${error.message}`);

      tags.push(...((upserted ?? []) as ResolvedTag[]));
      const tagIdBySlug = new Map(tags.map((tag) => [tag.slug, tag.id]));
      undo.tagIds = tags.filter((tag) => !existingSlugs.has(tag.slug)).map((tag) => tag.id);

      const links = slugsByBookmark
        .flatMap((assignment) =>
          assignment.slugs.map((slug) => ({
            bookmark_id: assignment.bookmarkId,
            tag_id: tagIdBySlug.get(slug),
          })),
        )
        .filter((link): link is { bookmark_id: string; tag_id: string } => Boolean(link.tag_id));

      if (links.length > 0) {
        const { error: linkError } = await admin
          .from("bookmark_tags")
          .upsert(links, { onConflict: "bookmark_id,tag_id", ignoreDuplicates: true });
        if (linkError) throw new Error(`Could not attach tags: ${linkError.message}`);
        tagLinks = links.length;
        undo.tagLinks = links
          .filter((link) => !prior.has(`${link.bookmark_id}:${link.tag_id}`))
          .map((link) => ({ bookmarkId: link.bookmark_id, tagId: link.tag_id }));
      }

      await appendEvent({
        jobId: job.jobId,
        userId: job.userId,
        kind: "info",
        label: "Tags ready",
        detail: `${allSlugs.length} tag${allSlugs.length === 1 ? "" : "s"} · ${links.length} link${links.length === 1 ? "" : "s"}`,
      });
    }
  }

  const processed = batch.assignments.length;
  await updateJob(job.jobId, {
    processed: processedSoFar + processed,
    progress: progressPercent({
      processed: processedSoFar + processed,
      totalItems: job.totalItems,
      stepIndex,
      totalSteps,
    }),
    message: job.dryRun
      ? `Previewed ${processedSoFar + processed} of ${job.totalItems}`
      : `Processed ${processedSoFar + processed} of ${job.totalItems}`,
  });

  return {
    canceled: false,
    processed,
    tagLinks,
    tagsCreated,
    tags,
    tagCounts,
    evalFailures,
    undo,
    samples,
    timing,
  };
}

export async function finalizeStep(args: {
  job: LoadedJob;
  plan: ResolvedPlan;
  processed: number;
  foldersCreated: number;
  tagsCreated: number;
  tagLinks: number;
  canceled: boolean;
  totalSteps: number;
  telemetry: RunTelemetry;
  undo: JobUndo;
  preview: JobPreview | null;
  /** The plan a preview showed, stored so Apply can run exactly it. */
  approvedPlan: OrganizePlan | null;
  /**
   * The preview's per-bookmark decisions, stored so its apply replays them
   * instead of paying for a second round of routing calls.
   */
  assignments: PreviewAssignment[] | null;
  /**
   * Quality-check failures this run's own batches scored, if any.
   *
   * Recorded on the job and logged once, so a live prompt regression shows up as
   * a warning on the run that hit it instead of only in a manual eval.
   */
  evalFailures?: readonly string[];
}): Promise<void> {
  "use step";

  const { job, plan, processed, foldersCreated, tagsCreated, tagLinks, totalSteps } = args;

  // A cancel that lands after the last batch (or during planning, the slowest
  // step) still has to win over a "succeeded" write.
  const stopped = args.canceled || (await isJobCanceled(job.jobId));
  // Merged, never replaced: `carried` holds the scope, the queued ids and
  // `chargedItems`, and a preview without them cannot be applied (or billed).
  const result = { ...job.carried, processed, foldersCreated, tagsCreated, tagLinks };
  // A run that changed nothing gets no undo record, so the card never offers
  // "Undo" for work that did not happen.
  const undo = hasUndo(args.undo) ? args.undo : undefined;

  if (job.dryRun) {
    await updateJob(job.jobId, {
      status: stopped ? "canceled" : "succeeded",
      step: "finalize",
      step_label: stepLabel(job.kind, "finalize"),
      step_index: totalSteps,
      progress: stopped ? 0 : 100,
      processed,
      message: stopped
        ? "Preview stopped — nothing was changed"
        : "Preview ready — nothing was changed",
      error: null,
      finished_at: new Date().toISOString(),
      result: {
        ...result,
        summary: plan.summary,
        folders: plan.folders.map((folder) => folder.name),
        tags: plan.tags.map((tag) => tag.name),
        preview: args.preview,
        telemetry: args.telemetry,
        canceled: stopped || undefined,
        ...(args.approvedPlan ? { plan: args.approvedPlan } : {}),
        ...(args.assignments && args.assignments.length > 0
          ? { assignments: args.assignments }
          : {}),
      } as unknown as Json,
    });
    await appendEvent({
      jobId: job.jobId,
      userId: job.userId,
      kind: "result",
      label: "Preview ready",
      detail: `${processed} of ${job.totalItems} bookmarks would be organized`,
    });
    return;
  }

  if (stopped) {
    await updateJob(job.jobId, {
      status: "canceled",
      message: `Stopped after ${processed} of ${job.totalItems}`,
      // Item-based, not step-based: a run stopped during planning completed zero
      // of its steps, and finishing the step counter would paint a full bar over
      // "0 of 26 processed".
      progress: job.totalItems > 0 ? Math.round((processed / job.totalItems) * 100) : 0,
      finished_at: new Date().toISOString(),
      processed,
      ...(undo ? { undo: undo as unknown as Json } : {}),
      result: {
        ...result,
        canceled: true,
        telemetry: args.telemetry,
      } as unknown as Json,
    });
    return;
  }

  const message = describeResult({
    mode: job.kind,
    processed,
    foldersCreated,
    tagsCreated,
    tagsApplied: tagLinks,
  });

  await updateJob(job.jobId, {
    status: "succeeded",
    step: "finalize",
    step_label: stepLabel(job.kind, "finalize"),
    step_index: totalSteps,
    progress: 100,
    processed,
    message,
    error: null,
    finished_at: new Date().toISOString(),
    ...(undo ? { undo: undo as unknown as Json } : {}),
    result: {
      ...result,
      summary: plan.summary,
      folders: plan.folders.map((folder) => folder.name),
      tags: plan.tags.map((tag) => tag.name),
      telemetry: args.telemetry,
      ...(args.evalFailures?.length ? { eval: { failures: args.evalFailures } } : {}),
    } as unknown as Json,
  });

  if (args.evalFailures?.length) {
    await appendEvent({
      jobId: job.jobId,
      userId: job.userId,
      kind: "warn",
      label: "Quality check",
      detail: args.evalFailures.slice(0, 3).join(" · "),
    });
  }

  await appendEvent({
    jobId: job.jobId,
    userId: job.userId,
    kind: "result",
    label: "Finished",
    detail: message,
  });
}

export async function failJobStep(job: LoadedJob, error: string): Promise<void> {
  "use step";

  await updateJob(job.jobId, {
    status: "failed",
    error: error.slice(0, 500),
    message: error.slice(0, 200),
    finished_at: new Date().toISOString(),
  });
  await appendEvent({
    jobId: job.jobId,
    userId: job.userId,
    kind: "error",
    label: "Failed",
    detail: error.slice(0, 500),
  });
}

/** True when a run actually changed something worth reverting. */
function hasUndo(undo: JobUndo): boolean {
  return (
    undo.bookmarks.length > 0 ||
    undo.folderIds.length > 0 ||
    undo.tagIds.length > 0 ||
    undo.tagLinks.length > 0
  );
}

/**
 * How many decision calls a batch issues.
 *
 * One per bookmark, except when the plan has no folders: `routeBookmarkBatch`
 * answers without a model call in that case, and the telemetry should say so.
 */
function routableCalls(bookmarks: number, folders: number): number {
  return folders === 0 ? 0 : bookmarks;
}
