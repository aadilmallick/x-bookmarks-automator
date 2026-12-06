import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ActiveJobExistsError } from "@/lib/ai/jobs/errors";
import { sumUsage, type BudgetUsage, type UsageRow } from "@/lib/ai/jobs/budget";
import type { OrganizePlan } from "@/lib/ai/plan";
import type { JobUndo, PreviewAssignment } from "@/lib/ai/jobs/types";
import type { Json } from "@/lib/types";
import { progressPercent, stepLabel } from "@/lib/ai/jobs/progress";
import {
  appendLogEntry,
  isTerminalStatus,
  type AiJob,
  type AiJobLogEntry,
  type AiJobLogKind,
  type JobKind,
  type JobStatus,
} from "@/lib/ai/jobs/types";

/**
 * Durable AI job persistence.
 *
 * Reads that answer the browser go through the caller's RLS-scoped client (so a
 * user can never read someone else's job). Everything the worker writes uses
 * the service-role client, which is why every write here is also filtered by
 * `user_id`: the workflow steps receive that id from the owning request only.
 */

const JOB_COLUMNS =
  "id,user_id,kind,status,step,step_label,step_index,total_steps,progress,processed,total_items,message,result,error,log,dry_run,run_id,created_at,updated_at,started_at,finished_at";

/** Columns needed by an undo, never sent to the browser. */
const UNDO_COLUMNS = `${JOB_COLUMNS},undo`;

export interface CreateJobArgs {
  userId: string;
  kind: JobKind;
  totalItems: number;
  totalSteps: number;
  bookmarkIds: string[];
  scope: Record<string, string | null>;
  /**
   * A plan the user already approved (an apply of a preview). Stored on the job
   * so the workflow can skip planning and run exactly this plan.
   */
  plan?: OrganizePlan | null;
  /**
   * The preview's per-bookmark decisions, stored so its apply replays them.
   * Only meaningful together with `plan`.
   */
  assignments?: PreviewAssignment[] | null;
  /**
   * Bookmarks this run is billed for against the daily allowance.
   *
   * `0` for a replayed apply, which spends no model call. Defaults to
   * `totalItems`, so every other path is charged for what it asks for.
   */
  chargedItems?: number;
  /** Compute-only run: the workflow records a preview and writes nothing. */
  dryRun?: boolean;
}

export async function createJob(args: CreateJobArgs): Promise<AiJob> {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("ai_jobs")
    .insert({
      user_id: args.userId,
      kind: args.kind,
      status: "queued",
      total_items: args.totalItems,
      total_steps: args.totalSteps,
      step: "queued",
      step_label: "Queued",
      message: "Waiting for a worker",
      dry_run: args.dryRun ?? false,
      result: {
        bookmarkIds: args.bookmarkIds,
        scope: args.scope,
        plan: args.plan ?? null,
        assignments: args.assignments ?? null,
        chargedItems: args.chargedItems ?? args.totalItems,
      },
    })
    .select(JOB_COLUMNS)
    .single<AiJob>();

  // The partial unique index is the real single-job guard: two concurrent
  // requests both pass the pre-check, and exactly one insert wins.
  if (error?.code === "23505") throw new ActiveJobExistsError();
  if (error || !data) throw new Error(`Could not create the job: ${error?.message ?? "unknown error"}`);
  return data;
}

/** The queued/running job for this user, if any (service role). */
export async function findActiveJob(userId: string): Promise<Pick<AiJob, "id" | "kind"> | null> {
  const { data, error } = await getAdminSupabase()
    .from("ai_jobs")
    .select("id,kind")
    .eq("user_id", userId)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<Pick<AiJob, "id" | "kind">>();
  if (error) throw new Error(`Could not check for a running job: ${error.message}`);
  return data ?? null;
}

/** Runs and bookmarks this account spent inside the budget window. */
export async function recentJobUsage(
  userId: string,
  windowHours: number,
): Promise<BudgetUsage> {
  const since = new Date(Date.now() - windowHours * 60 * 60 * 1000).toISOString();
  // The billed count is projected out of the blob rather than read whole: a
  // preview's `result` carries every decision it made, and summing rows in
  // JavaScript would move megabytes to add one integer per row.
  const { data, error } = await getAdminSupabase()
    .from("ai_jobs")
    .select("total_items, result->chargedItems")
    .eq("user_id", userId)
    .gte("created_at", since)
    .limit(500);

  if (error) throw new Error(`Could not read AI usage: ${error.message}`);

  return sumUsage((data ?? []) as UsageRow[]);
}

/**
 * The newest jobs for this user, finished ones included.
 *
 * `listActiveJobs` answers "is something running"; this answers "what did I
 * just preview", which is how a browser tab that was closed during a preview
 * gets its Apply button back. RLS-scoped, so it only ever returns their rows.
 */
export async function listRecentJobs(
  supabase: SupabaseClient,
  userId: string,
  limit = 5,
): Promise<AiJob[]> {
  const { data, error } = await supabase
    .from("ai_jobs")
    .select(JOB_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not list jobs: ${error.message}`);
  return (data ?? []) as AiJob[];
}

/**
 * Retention: drop this user's job history past the configured window.
 *
 * Called on start rather than by a cron, because a cron would need a scheduler
 * this deployment does not have, and one indexed delete per start is cheap.
 */
export async function purgeOldJobs(userId: string, retentionDays: number): Promise<void> {
  const before = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await getAdminSupabase()
    .from("ai_jobs")
    .delete()
    .eq("user_id", userId)
    .lt("created_at", before);
  if (error) console.warn("[ai/jobs] retention purge failed", error.message);
}

/** Full row including the undo record. Service role only. */
export async function getJobWithUndo(jobId: string): Promise<AiJob | null> {
  const { data, error } = await getAdminSupabase()
    .from("ai_jobs")
    .select(UNDO_COLUMNS)
    .eq("id", jobId)
    .maybeSingle<AiJob & { undo: JobUndo | null }>();
  if (error) throw new Error(`Could not load the job: ${error.message}`);
  return data;
}

export async function getJobAdmin(jobId: string): Promise<AiJob | null> {
  const { data, error } = await getAdminSupabase()
    .from("ai_jobs")
    .select(JOB_COLUMNS)
    .eq("id", jobId)
    .maybeSingle<AiJob>();
  if (error) throw new Error(`Could not load the job: ${error.message}`);
  return data;
}

/** RLS-scoped read used by the API routes. */
export async function getJobForUser(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
): Promise<AiJob | null> {
  const { data, error } = await supabase
    .from("ai_jobs")
    .select(JOB_COLUMNS)
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle<AiJob>();
  if (error) throw new Error(`Could not load the job: ${error.message}`);
  return data;
}

export interface JobPatch {
  status?: JobStatus;
  step?: string | null;
  step_label?: string | null;
  step_index?: number;
  total_steps?: number;
  progress?: number;
  processed?: number;
  total_items?: number;
  message?: string | null;
  result?: Json;
  /** Previous state for undo; written once, at the end of a real run. */
  undo?: Json;
  dry_run?: boolean;
  error?: string | null;
  run_id?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export async function updateJob(jobId: string, patch: JobPatch): Promise<void> {
  let query = getAdminSupabase()
    .from("ai_jobs")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", jobId);

  // Cancellation must survive a step finishing.
  //
  // A long step (the planner takes tens of seconds) used to write
  // `status: "running"` on completion, which resurrected a job the user had
  // already stopped — every later boundary check then saw "running" and the run
  // carried on to a "succeeded" outcome. Non-terminal writes now skip canceled
  // rows; terminal writes (the ones that end a run) are still allowed.
  if (patch.status && !isTerminalStatus(patch.status)) {
    query = query.neq("status", "canceled");
  }

  const { error } = await query;
  if (error) throw new Error(`Could not update the job: ${error.message}`);
}

export async function appendEvent(args: {
  jobId: string;
  userId: string;
  kind?: AiJobLogKind;
  label: string;
  detail?: string | null;
}): Promise<void> {
  const admin = getAdminSupabase();
  const { data } = await admin
    .from("ai_jobs")
    .select("log")
    .eq("id", args.jobId)
    .eq("user_id", args.userId)
    .maybeSingle<{ log: AiJobLogEntry[] | null }>();

  const current = Array.isArray(data?.log) ? data.log : [];
  const next = appendLogEntry(current, {
    at: new Date().toISOString(),
    kind: args.kind ?? "info",
    label: args.label.slice(0, 200),
    detail: args.detail?.slice(0, 600) ?? null,
  });

  // `appendLogEntry` returns the same array for a repeated line, so a retried
  // step costs no write at all.
  if (next === current) return;

  const { error } = await admin
    .from("ai_jobs")
    .update({ log: next, updated_at: new Date().toISOString() })
    .eq("id", args.jobId)
    .eq("user_id", args.userId);
  if (error) throw new Error(`Could not record job progress: ${error.message}`);
}

/** What a workflow step needs in order to report where the job is. */
export interface StepProgress {
  jobId: string;
  userId: string;
  kind: JobKind;
  totalItems: number;
}

/**
 * Advance the visible step, then log it.
 *
 * One helper so `step_index`, `step_label`, `progress` and the event log can
 * never drift apart — the UI derives "what is it doing" from both.
 */
export async function beginStep(
  job: StepProgress,
  args: {
    step: string;
    stepIndex: number;
    totalSteps: number;
    message?: string;
    /** Items already applied before this step. */
    processed?: number;
  },
): Promise<void> {
  const processed = args.processed ?? 0;
  const label = stepLabel(job.kind, args.step);

  await updateJob(job.jobId, {
    status: "running",
    step: args.step,
    step_label: label,
    step_index: args.stepIndex,
    total_steps: args.totalSteps,
    message: args.message ?? label,
    progress: progressPercent({
      processed,
      totalItems: job.totalItems,
      stepIndex: args.stepIndex,
      totalSteps: args.totalSteps,
    }),
    processed,
    total_items: job.totalItems,
  });
  await appendEvent({
    jobId: job.jobId,
    userId: job.userId,
    kind: "step",
    label,
    detail: args.message ?? null,
  });
}

/** Jobs for this user that are still queued or running, newest first. */
export async function listActiveJobs(
  supabase: SupabaseClient,
  userId: string,
): Promise<AiJob[]> {
  const { data, error } = await supabase
    .from("ai_jobs")
    .select(JOB_COLUMNS)
    .eq("user_id", userId)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error(`Could not list jobs: ${error.message}`);
  return (data ?? []) as AiJob[];
}

/**
 * Cooperative cancellation check.
 *
 * Steps call this at every boundary. The flag lives in the database, so a
 * cancel issued from any device stops the run at the next step — no shared
 * memory required.
 */
export async function isJobCanceled(jobId: string): Promise<boolean> {
  const { data } = await getAdminSupabase()
    .from("ai_jobs")
    .select("status")
    .eq("id", jobId)
    .maybeSingle<{ status: JobStatus }>();
  return data?.status === "canceled";
}

/** Mark the job canceled now; the run itself stops at its next boundary. */
export async function cancelJobForUser(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
): Promise<boolean> {
  const job = await getJobForUser(supabase, userId, jobId);
  if (!job) return false;
  if (isTerminalStatus(job.status)) return true;

  const { error } = await getAdminSupabase()
    .from("ai_jobs")
    .update({
      status: "canceled",
      message: "Canceled",
      error: null,
      finished_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("user_id", userId);
  if (error) throw new Error(`Could not cancel the job: ${error.message}`);

  await appendEvent({
    jobId,
    userId,
    kind: "warn",
    label: "Canceled by you",
    detail: "The run stops at the next step boundary.",
  });
  return true;
}
