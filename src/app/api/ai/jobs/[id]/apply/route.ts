import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { applyPreviewForUser } from "@/lib/ai/jobs/apply-preview";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Apply a preview.
 *
 * All the checks live in `applyPreviewForUser`, because the chat agent calls the
 * same helper: the AI opt-out, the Pro plan, "is this row mine", "is it a
 * preview", "was it already applied or undone", "is it too old to trust", and
 * the budget/conflict mapping. This handler only proves the request came from
 * our own origin and that someone is signed in.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to organize bookmarks.", 401);

  const { id } = await params;

  try {
    const outcome = await applyPreviewForUser({
      supabase: auth.supabase,
      userId: auth.user.id,
      previewId: id,
    });

    if (!outcome.ok) {
      return jsonError(
        outcome.error,
        outcome.status,
        outcome.jobId ? { jobId: outcome.jobId } : undefined,
      );
    }

    return jsonOk(
      { job: outcome.job, appliedPreviewId: outcome.previewId, totalItems: outcome.totalItems },
      202,
    );
  } catch (error) {
    // The helper maps its own failures; this is the last line of defence so the
    // browser always gets JSON rather than an HTML error page.
    console.error("[ai/jobs/apply] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not apply that preview.", 500);
  }
}
