import type { SupabaseClient } from "@supabase/supabase-js";
import { getAuthContext } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api";
import { getJobForUser } from "@/lib/ai/jobs/store";
import { isActiveJob, type AiJobSnapshot } from "@/lib/ai/jobs/types";

export const dynamic = "force-dynamic";
/** Slightly above the long-poll window below, so the function is not cut mid-wait. */
export const maxDuration = 30;

/** How long one poll may hold the connection open waiting for a change. */
const WAIT_MS = 12_000;
/** Granularity of the database re-check while waiting. */
const TICK_MS = 600;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Near-realtime job progress over long polling.
 *
 * One row is the whole state: status, step, counts and the activity log. The
 * browser keeps a request open; while nothing has changed we re-read every
 * 600 ms for up to 12 s, then answer and the client immediately polls again.
 * That gives sub-second step visibility without a websocket, and it keeps
 * working when the run outlives the page or the tab is reopened later.
 *
 * Change detection is the row's own `updated_at`, so there is no cursor to
 * carry and nothing to reconcile on the client.
 *
 * `wait=0` returns immediately — used by the cancel settle loop and for tests.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to watch AI jobs.", 401);

  const { id } = await params;
  const wait = new URL(request.url).searchParams.get("wait") !== "0";
  const deadline = wait ? Date.now() + WAIT_MS : 0;

  return pollJob(auth.supabase, auth.user.id, id, { wait, deadline });
}

async function pollJob(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  options: { wait: boolean; deadline: number },
) {
  /** The `updated_at` seen first; any other value means the worker wrote. */
  let baseline: string | null = null;

  for (;;) {
    const job = await getJobForUser(supabase, userId, jobId);
    if (!job) return jsonError("Job not found.", 404);

    const done = !isActiveJob(job);
    const snapshot: AiJobSnapshot = { job, done };

    if (!options.wait) return jsonOk(snapshot);
    if (baseline === null) {
      baseline = job.updated_at;
    } else if (job.updated_at !== baseline) {
      return jsonOk(snapshot);
    }
    if (done || Date.now() >= options.deadline) return jsonOk(snapshot);

    await sleep(TICK_MS);
  }
}
