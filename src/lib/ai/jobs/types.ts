import type { OrganizePlan } from "@/lib/ai/plan";
import type { Json } from "@/lib/types";

/**
 * Durable AI job types.
 *
 * A job is the durable record of one user's long AI operation. It runs in the
 * background (Vercel Workflow) and carries its own activity log, so the browser
 * can long-poll one row for near-realtime progress instead of holding a socket.
 */

export const JOB_KINDS = ["auto-sort", "auto-tag"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export const JOB_STATUSES = ["queued", "running", "succeeded", "failed", "canceled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Statuses that end a run; nothing may move a job out of one. */
export function isTerminalStatus(status: JobStatus): boolean {
  return status === "succeeded" || status === "failed" || status === "canceled";
}

export type AiJobLogKind = "step" | "info" | "warn" | "error" | "result";

/** One line of the job's activity log, newest last. */
export interface AiJobLogEntry {
  /** ISO timestamp, written by the worker. */
  at: string;
  kind: AiJobLogKind;
  label: string;
  detail: string | null;
}

/**
 * The log lives in `ai_jobs.log`, capped so a runaway run cannot grow the row.
 *
 * It replaced a second table (`ai_job_events`): the card renders six lines, and
 * an array on the row it already polls needs no cursor, no second policy and no
 * second query per tick.
 */
export const MAX_JOB_LOG = 40;

/** Append one entry, collapsing a repeat of the previous line. */
export function appendLogEntry(
  log: readonly AiJobLogEntry[],
  entry: AiJobLogEntry,
): readonly AiJobLogEntry[] {
  const last = log[log.length - 1];
  // A retried step re-runs the same beginStep/appendEvent pair; collapsing an
  // identical consecutive line keeps the card readable.
  if (last && last.kind === entry.kind && last.label === entry.label && last.detail === entry.detail) {
    return log;
  }
  return [...log, entry].slice(-MAX_JOB_LOG);
}

/**
 * What a dry run found: enough to judge a plan without opening the database.
 *
 * Counts, not a diff: the card answers "which folders, how full, which tags" and
 * the user can apply the same scope for real from the job id.
 */
export interface JobPreview {
  kind: JobKind;
  bookmarks: number;
  folders: Array<{ name: string; existing: boolean; count: number }>;
  tags: Array<{ name: string; count: number }>;
  samples: Array<{ bookmarkId: string; folder: string | null; tags: string[] }>;
}

/**
 * One bookmark's routing decision, exactly as a preview made it.
 *
 * Stored by a preview and replayed by its apply so the run files each bookmark
 * where the preview said, with no second opinion and no model call.
 *
 * The folder is a **slug**, not an id: a folder that did not exist yet only gets
 * a real id when the apply creates it, and the preview's plan refers to it as
 * `preview:<slug>`. `level` is the curriculum rung 0–3 and `confidence` the
 * decision's own confidence, so the replayed write is the previewed write.
 */
export interface PreviewAssignment {
  bookmarkId: string;
  /** Folder slug, or null for the inbox. */
  folder: string | null;
  level: number;
  confidence: number;
}

/** Previous state of one bookmark, captured before a run changed it. */
export interface UndoBookmark {
  id: string;
  folder_id: string | null;
  ai_level: number | null;
  ai_order: number | null;
  ai_confidence: number | null;
}

/** Everything a real run needs to undo itself. */
export interface JobUndo {
  bookmarks: UndoBookmark[];
  /** Folders this run created; deleted on undo only when still empty. */
  folderIds: string[];
  /** Tags this run created; deleted on undo only when still unused. */
  tagIds: string[];
  /** Tag links this run added, removed on undo. */
  tagLinks: Array<{ bookmarkId: string; tagId: string }>;
}

/** Shape check for a stored undo blob before any write is planned from it. */
export function isJobUndo(value: unknown): value is JobUndo {
  if (!value || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  return (
    Array.isArray(raw.bookmarks) &&
    Array.isArray(raw.folderIds) &&
    Array.isArray(raw.tagIds) &&
    Array.isArray(raw.tagLinks)
  );
}

/** The update a captured bookmark row turns back into. */
export function restorePatch(entry: UndoBookmark) {
  return {
    folder_id: entry.folder_id,
    ai_level: entry.ai_level,
    ai_order: entry.ai_order,
    ai_confidence: entry.ai_confidence,
  };
}

/** The typed view of `ai_jobs.result`, which is untyped jsonb in the database. */
export interface JobResult {
  bookmarkIds?: string[];
  scope?: Record<string, string | null> | null;
  /**
   * The plan a preview showed. An apply seeds its job with it, so the run creates
   * the folders the user approved instead of planning again.
   */
  plan?: OrganizePlan | null;
  /**
   * Per-bookmark decisions the preview made, replayed by its apply.
   *
   * A complete auto-sort preview stores one per queued bookmark, but a preview
   * that lost a decision to a flaky call still stores what it has: the apply
   * replays those and decides only the gaps. Auto-tag has no routing step, so
   * its previews carry none.
   */
  assignments?: PreviewAssignment[] | null;
  /**
   * Bookmarks this run was billed for against the daily allowance.
   *
   * `0` for a replayed apply, which writes stored decisions and calls no model.
   * Read by `recentJobUsage`, so a preview and its apply do not spend the same
   * allowance twice.
   */
  chargedItems?: number;
  /** Set on a preview once its apply started, so it cannot be applied twice. */
  appliedAt?: string;
  /** The run that applied this preview. */
  appliedJobId?: string;
  /** Quality-check failures from the run's own eval, when it had any. */
  eval?: { failures: string[] };
  undo?: JobUndo;
  preview?: JobPreview;
  telemetry?: unknown;
  undoneAt?: string;
  canceled?: boolean;
  summary?: string;
  processed?: number;
  foldersCreated?: number;
  tagsCreated?: number;
  tagLinks?: number;
}

/** Read `ai_jobs.result` without trusting its shape. */
export function readJobResult(job: Pick<AiJob, "result"> | null | undefined): JobResult {
  const value = job?.result;
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as JobResult;
}

export interface AiJob {
  id: string;
  user_id: string;
  kind: JobKind;
  status: JobStatus;
  step: string | null;
  step_label: string | null;
  step_index: number;
  total_steps: number;
  progress: number;
  processed: number;
  total_items: number;
  message: string | null;
  result: Json | null;
  error: string | null;
  log: AiJobLogEntry[] | null;
  /** True when the run only previewed its changes. */
  dry_run: boolean;
  /** Present only when the row was read with `getJobWithUndo`. */
  undo?: JobUndo | null;
  run_id: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
}

/** Snapshot returned by the polling endpoint. */
export interface AiJobSnapshot {
  job: AiJob;
  /** True when the job reached a terminal status. */
  done: boolean;
}

export const JOB_LABELS: Record<JobKind, string> = {
  "auto-sort": "Auto-sort",
  "auto-tag": "Auto-tag",
};

export function isActiveJob(job: Pick<AiJob, "status"> | null | undefined): boolean {
  return job?.status === "queued" || job?.status === "running";
}
