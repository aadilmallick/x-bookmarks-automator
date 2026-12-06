import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { UndoUnavailableError, undoJobForUser } from "@/lib/ai/jobs/undo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Undo a finished run.
 *
 * The run recorded the previous state of every row it touched; this replays it.
 * Ownership is checked through RLS before anything is restored, and the undo
 * blob itself is read with the service role because it is never part of the
 * browser's job snapshot.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to undo a run.", 401);

  const { id } = await params;

  try {
    const summary = await undoJobForUser(auth.supabase, auth.user.id, id);
    if (!summary) return jsonError("Job not found.", 404);
    return jsonOk({ result: summary });
  } catch (error) {
    if (error instanceof UndoUnavailableError) return jsonError(error.message, 409);
    console.error("[ai/jobs/undo] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not undo that run.", 500);
  }
}
