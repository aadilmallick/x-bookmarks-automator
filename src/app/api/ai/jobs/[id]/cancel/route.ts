import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { cancelJobForUser } from "@/lib/ai/jobs/store";

export const dynamic = "force-dynamic";

/**
 * Cancel a running job.
 *
 * Cancellation is cooperative: the flag is written immediately so the UI can
 * confirm, and each workflow step checks it at its boundary. A batch already in
 * flight finishes (it is a few hundred milliseconds of decisions) so the vault
 * never holds a half-applied batch.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to cancel a job.", 401);

  const { id } = await params;

  try {
    // `cancelJobForUser` reports "not found" itself, and is a no-op on a job
    // that already ended.
    const canceled = await cancelJobForUser(auth.supabase, auth.user.id, id);
    if (!canceled) return jsonError("Job not found.", 404);

    return jsonOk({ ok: true });
  } catch (error) {
    console.error("[ai/jobs/cancel] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not cancel that job.", 500);
  }
}
