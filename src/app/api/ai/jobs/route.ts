import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { aiJobRequestSchema } from "@/lib/validation";
import { isActiveSubscription } from "@/lib/plan";
import { AI_OPT_OUT_MESSAGE, isAiEnabled } from "@/lib/ai/access";
import { EmptyScopeError, resolveJobScope } from "@/lib/ai/jobs/scope";
import {
  ActiveJobExistsError,
  AiBudgetExceededError,
  JobStartError,
  startOrganizationJob,
} from "@/lib/ai/jobs/start";
import { listActiveJobs, listRecentJobs } from "@/lib/ai/jobs/store";

export const dynamic = "force-dynamic";
/** Starting a run only enqueues it; the work happens in the workflow. */
export const maxDuration = 60;

/**
 * Start a durable AI job.
 *
 * Pro-only: every bookmark costs a decision-model call, so the plan check runs
 * before any row is created. The selection is re-resolved against the caller's
 * own rows — a client cannot ask us to organize someone else's vault.
 *
 * `dryRun` is the same run with every write suppressed: it answers "what would
 * this do" and stores a preview on the job, so an expensive plan can be judged
 * before it touches 300 bookmarks.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to organize bookmarks.", 401);

  const profile = await getProfile(auth.supabase, auth.user.id);
  if (!isAiEnabled(profile)) return jsonError(AI_OPT_OUT_MESSAGE, 403);
  if (!isActiveSubscription(profile)) {
    return jsonError("AI organization is a Pro feature. Upgrade to use it.", 402);
  }

  const parsed = await parseBody(request, aiJobRequestSchema);
  if (!parsed.ok) return parsed.response;

  const { kind, bookmarkIds, folderId, view, instruction, dryRun } = parsed.data;

  try {
    const scope = await resolveJobScope({
      supabase: auth.supabase,
      userId: auth.user.id,
      request: { bookmarkIds, folderId, view },
    });

    const job = await startOrganizationJob({
      userId: auth.user.id,
      kind,
      ids: scope.ids,
      scope: scope.scope,
      instruction: instruction ?? null,
      dryRun,
    });

    return jsonOk({ job, totalItems: scope.ids.length }, 202);
  } catch (error) {
    if (error instanceof EmptyScopeError) return jsonError(error.message, 404);
    if (error instanceof ActiveJobExistsError) {
      return jsonError(error.message, 409, { jobId: error.jobId });
    }
    if (error instanceof AiBudgetExceededError) return jsonError(error.message, 429);
    if (error instanceof JobStartError) {
      console.error("[ai/jobs] start failed", error.message);
      return jsonError("The background runner is unavailable. Nothing was changed.", 503);
    }
    console.error("[ai/jobs] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not start that job.", 500);
  }
}

/**
 * Jobs for the current user.
 *
 * `jobs` is what is queued or running, so a reload reattaches to a live run.
 * `recent` is the newest few finished rows, so a **preview** that finished while
 * the tab was closed still has a way back to its Apply button — the card is the
 * only place that button exists, and losing it loses a run the user paid for.
 * Three is enough for the resume picker and keeps the payload small.
 */
export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view AI jobs.", 401);

  try {
    const [jobs, recent] = await Promise.all([
      listActiveJobs(auth.supabase, auth.user.id),
      listRecentJobs(auth.supabase, auth.user.id, 3),
    ]);
    return jsonOk({ jobs, recent });
  } catch (error) {
    console.error("[ai/jobs] list failed", error instanceof Error ? error.message : error);
    return jsonError("Could not load AI jobs.", 500);
  }
}
