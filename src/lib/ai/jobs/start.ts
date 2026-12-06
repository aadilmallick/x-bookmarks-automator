import "server-only";

import { start } from "workflow/api";
import {
  createJob,
  findActiveJob,
  purgeOldJobs,
  recentJobUsage,
  updateJob,
} from "@/lib/ai/jobs/store";
import { BUDGET_WINDOW_HOURS, evaluateBudget, describeBudget } from "@/lib/ai/jobs/budget";
import { ActiveJobExistsError, AiBudgetExceededError, JobStartError } from "@/lib/ai/jobs/errors";
import { totalStepCount } from "@/lib/ai/jobs/progress";
import type { OrganizePlan } from "@/lib/ai/plan";
import { optionalEnv } from "@/lib/env";
import { autoOrganizeWorkflow } from "@/workflows/auto-organize";
import type { AiJob, JobKind, PreviewAssignment } from "@/lib/ai/jobs/types";

/**
 * Create the durable job row, then hand it to the Workflow runtime.
 *
 * The row exists before the run starts so that:
 *   - the browser gets an id it can poll immediately, even if the worker is slow;
 *   - a crash between `start()` and the first step still leaves an auditable job.
 *
 * Both guards run here rather than in the route, because the chat agent starts
 * jobs through a tool that never touches the route: one run at a time and the
 * daily budget have to hold on every path that spends credits.
 */

export { JobStartError } from "@/lib/ai/jobs/errors";
export { ActiveJobExistsError, AiBudgetExceededError } from "@/lib/ai/jobs/errors";

const DEFAULT_RETENTION_DAYS = 30;

function retentionDays(): number {
  const parsed = Number.parseInt(optionalEnv("AI_JOB_RETENTION_DAYS") ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RETENTION_DAYS;
}

export async function startOrganizationJob(args: {
  userId: string;
  kind: JobKind;
  ids: string[];
  scope: Record<string, string | null>;
  instruction?: string | null;
  /** An approved plan to run instead of planning again (apply of a preview). */
  plan?: OrganizePlan | null;
  /** The approved plan's per-bookmark choices, replayed without model calls. */
  assignments?: PreviewAssignment[] | null;
  /** Compute the plan/preview without writing anything. */
  dryRun?: boolean;
}): Promise<AiJob> {
  // One run at a time. The read gives a helpful 409; the unique index on
  // `ai_jobs (user_id) where status in ('queued','running')` makes it true even
  // when two requests race past this check.
  const active = await findActiveJob(args.userId);
  if (active) throw new ActiveJobExistsError(active.id);

  // A replayed apply (a preview's plan plus its per-bookmark choices) makes no
  // model call, so it is not charged against the bookmark allowance. It still
  // counts as a run, which is what the run limit is for. Both halves are
  // required, matching `loadJobStep`, which only replays when it has both.
  const replaying = Boolean(args.plan && args.assignments?.length);

  const decision = evaluateBudget({
    usage: await recentJobUsage(args.userId, BUDGET_WINDOW_HOURS),
    requestedItems: args.ids.length,
    chargeItems: !replaying,
  });
  if (!decision.allowed) {
    console.warn("[ai/jobs] budget exceeded", args.userId, describeBudget(decision));
    throw new AiBudgetExceededError(decision.reason ?? "jobs");
  }

  const job = await createJob({
    userId: args.userId,
    kind: args.kind,
    totalItems: args.ids.length,
    totalSteps: totalStepCount(args.kind, args.ids.length),
    bookmarkIds: args.ids,
    scope: { ...args.scope, instruction: args.instruction ?? null },
    plan: args.plan ?? null,
    assignments: args.assignments ?? null,
    // What the run is billed for, which is what a later budget check sums. A
    // replay is charged for nothing because it makes no model call.
    chargedItems: replaying ? 0 : args.ids.length,
    dryRun: args.dryRun ?? false,
  });

  // Retention runs after the insert so a purge failure cannot block the run.
  await purgeOldJobs(args.userId, retentionDays());

  try {
    const run = await start(autoOrganizeWorkflow, [job.id]);
    await updateJob(job.id, { run_id: run.runId });
    return { ...job, run_id: run.runId };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The background runner is unavailable.";
    await updateJob(job.id, {
      status: "failed",
      error: message.slice(0, 500),
      message: "Could not start the background run",
      finished_at: new Date().toISOString(),
    });
    throw new JobStartError(message);
  }
}
