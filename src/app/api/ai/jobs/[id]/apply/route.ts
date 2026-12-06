import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { AI_OPT_OUT_MESSAGE, isAiEnabled } from "@/lib/ai/access";
import { isActiveSubscription } from "@/lib/plan";
import { getJobForUser } from "@/lib/ai/jobs/store";
import { readJobResult } from "@/lib/ai/jobs/types";
import {
  ActiveJobExistsError,
  AiBudgetExceededError,
  JobStartError,
  startOrganizationJob,
} from "@/lib/ai/jobs/start";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Apply a preview.
 *
 * A dry run stores its exact scope, its **plan** and the **per-bookmark choices**
 * it made, so applying is not "run it again and see what happens": it is the same
 * kind over the same ids, creating the folders the preview listed and filing each
 * bookmark exactly where the preview showed it, with no model call. The scope is
 * re-resolved by `startOrganizationJob`'s normal path, so ownership and limits
 * still hold; because the run spends no model call, only the daily *run* count is
 * charged (see `evaluateBudget({ chargeItems: false })`).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to organize bookmarks.", 401);

  const profile = await getProfile(auth.supabase, auth.user.id);
  if (!isAiEnabled(profile)) return jsonError(AI_OPT_OUT_MESSAGE, 403);
  if (!isActiveSubscription(profile)) {
    return jsonError("AI organization is a Pro feature. Upgrade to use it.", 402);
  }

  const { id } = await params;

  try {
    const preview = await getJobForUser(auth.supabase, auth.user.id, id);
    if (!preview) return jsonError("Job not found.", 404);
    if (!preview.dry_run) return jsonError("That run was not a preview.", 409);

    const stored = readJobResult(preview);
    const ids = Array.isArray(stored.bookmarkIds) ? stored.bookmarkIds : [];
    if (ids.length === 0) return jsonError("That preview has no bookmarks to apply.", 409);
    if (stored.undoneAt) return jsonError("That preview was undone.", 409);

    const job = await startOrganizationJob({
      userId: auth.user.id,
      kind: preview.kind,
      ids,
      scope: stored.scope ?? {},
      instruction: stored.scope?.instruction ?? null,
      // What the user approved: the workflow plans with this instead of calling
      // the planner again, and routes from the stored decisions instead of
      // deciding again. Both are validated in `loadJobStep` before any write.
      plan: stored.plan ?? null,
      assignments: stored.assignments ?? null,
      dryRun: false,
    });

    return jsonOk({ job, appliedPreviewId: preview.id, totalItems: ids.length }, 202);
  } catch (error) {
    if (error instanceof ActiveJobExistsError) {
      return jsonError(error.message, 409, { jobId: error.jobId });
    }
    if (error instanceof AiBudgetExceededError) return jsonError(error.message, 429);
    if (error instanceof JobStartError) {
      console.error("[ai/jobs/apply] start failed", error.message);
      return jsonError("The background runner is unavailable. Nothing was changed.", 503);
    }
    console.error("[ai/jobs/apply] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not apply that preview.", 500);
  }
}
