import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getProfile } from "@/lib/auth";
import { AI_OPT_OUT_MESSAGE, isAiEnabled } from "@/lib/ai/access";
import { isActiveSubscription } from "@/lib/plan";
import { getJobForUser, updateJob } from "@/lib/ai/jobs/store";
import { readJobResult, type AiJob } from "@/lib/ai/jobs/types";
import {
  ActiveJobExistsError,
  AiBudgetExceededError,
  JobStartError,
  startOrganizationJob,
} from "@/lib/ai/jobs/start";
import { PREVIEW_MAX_AGE_HOURS, previewAgeHours, previewAppliedAt, previewIsStale } from "@/lib/ai/jobs/preview";
import type { Json } from "@/lib/types";

/**
 * Apply a preview, as one path for every caller.
 *
 * This used to live in the route, which meant the chat agent could not offer
 * "apply that preview" without re-implementing the gates. They are inside the
 * helper for the same reason `startOrganizationJob` owns the budget: a second
 * entrance to the same spend must not be a way around the plan check.
 *
 * A dry run stores its exact scope, its **plan** and the **per-bookmark choices**
 * it made, so applying is not "run it again and see what happens": it is the same
 * kind over the same ids, creating the folders the preview listed and filing each
 * bookmark exactly where the preview showed it, with no model call.
 */

export type ApplyPreviewOutcome =
  | { ok: true; job: AiJob; previewId: string; totalItems: number }
  | { ok: false; status: number; error: string; jobId?: string };

export async function applyPreviewForUser(args: {
  /** The caller's RLS-scoped client: it can only read its own job row. */
  supabase: SupabaseClient;
  userId: string;
  previewId: string;
}): Promise<ApplyPreviewOutcome> {
  const { supabase, userId, previewId } = args;

  try {
    const profile = await getProfile(supabase, userId);
    if (!isAiEnabled(profile)) {
      return { ok: false, status: 403, error: AI_OPT_OUT_MESSAGE };
    }
    if (!isActiveSubscription(profile)) {
      return {
        ok: false,
        status: 402,
        error: "AI organization is a Pro feature. Upgrade to use it.",
      };
    }

    const preview = await getJobForUser(supabase, userId, previewId);
    if (!preview) return { ok: false, status: 404, error: "Job not found." };
    if (!preview.dry_run) {
      return { ok: false, status: 409, error: "That run was not a preview." };
    }

    const stored = readJobResult(preview);
    const ids = Array.isArray(stored.bookmarkIds) ? stored.bookmarkIds : [];
    if (ids.length === 0) {
      return { ok: false, status: 409, error: "That preview has no bookmarks to apply." };
    }
    if (stored.undoneAt) {
      return { ok: false, status: 409, error: "That preview was undone." };
    }

    // One preview, one apply. Without this a resumed card, or a second tab, could
    // queue the same decisions again and charge another run for work already done.
    if (previewAppliedAt(preview)) {
      const appliedJobId = (stored as { appliedJobId?: unknown }).appliedJobId;
      return {
        ok: false,
        status: 409,
        error: "That preview has already been applied.",
        ...(typeof appliedJobId === "string" ? { jobId: appliedJobId } : {}),
      };
    }

    if (previewIsStale(preview)) {
      const age = previewAgeHours(preview);
      return {
        ok: false,
        status: 409,
        error: `That preview is ${Math.round(age ?? PREVIEW_MAX_AGE_HOURS)}h old and your vault may have changed since. Preview again to apply it.`,
      };
    }

    const job = await startOrganizationJob({
      userId,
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

    // Mark the preview applied once the run exists, so a resumed card cannot
    // offer it again. The run has already started by now, so a failed marker is
    // logged rather than reported as a failed apply.
    const applied = {
      ...(stored as unknown as Record<string, unknown>),
      appliedAt: new Date().toISOString(),
      appliedJobId: job.id,
    } as unknown as Json;
    try {
      await updateJob(preview.id, { result: applied });
    } catch (error) {
      console.warn(
        "[ai/jobs/apply] could not mark the preview applied",
        preview.id,
        error instanceof Error ? error.message : error,
      );
    }

    return { ok: true, job, previewId: preview.id, totalItems: ids.length };
  } catch (error) {
    if (error instanceof ActiveJobExistsError) {
      return {
        ok: false,
        status: 409,
        error: error.message,
        ...(error.jobId ? { jobId: error.jobId } : {}),
      };
    }
    if (error instanceof AiBudgetExceededError) {
      return { ok: false, status: 429, error: error.message };
    }
    if (error instanceof JobStartError) {
      console.error("[ai/jobs/apply] start failed", error.message);
      return {
        ok: false,
        status: 503,
        error: "The background runner is unavailable. Nothing was changed.",
      };
    }
    console.error("[ai/jobs/apply] failed", error instanceof Error ? error.message : error);
    return { ok: false, status: 500, error: "Could not apply that preview." };
  }
}
