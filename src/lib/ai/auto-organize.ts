import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getProfile } from "@/lib/auth";
import { isActiveSubscription } from "@/lib/plan";
import { autoOrganizesAfterSync, isAiEnabled } from "@/lib/ai/access";
import { EmptyScopeError, resolveJobScope } from "@/lib/ai/jobs/scope";
import {
  ActiveJobExistsError,
  AiBudgetExceededError,
  startOrganizationJob,
} from "@/lib/ai/jobs/start";

/**
 * Opt-in: organize the Inbox right after a sync actually inserted something.
 *
 * Three conditions, all of them necessary: the user switched it on, they are
 * Pro, and the sync brought new rows (a no-op sync should cost nothing). A
 * failure here is logged and swallowed — a sync that stored bookmarks must not
 * report failure because the follow-up run could not start, and the user can
 * always press Auto-sort.
 */
export async function startAutoOrganizeAfterSync(args: {
  supabase: SupabaseClient;
  userId: string;
  inserted: number;
}): Promise<string | null> {
  const { supabase, userId, inserted } = args;
  if (inserted <= 0) return null;

  const profile = await getProfile(supabase, userId);
  if (!profile || !isAiEnabled(profile) || !autoOrganizesAfterSync(profile)) return null;
  if (!isActiveSubscription(profile)) return null;

  try {
    const scope = await resolveJobScope({ supabase, userId, request: { view: "inbox" } });
    const job = await startOrganizationJob({
      userId,
      kind: "auto-sort",
      ids: scope.ids,
      scope: { ...scope.scope, source: "sync" },
    });
    return job.id;
  } catch (error) {
    if (
      error instanceof EmptyScopeError ||
      error instanceof ActiveJobExistsError ||
      error instanceof AiBudgetExceededError
    ) {
      return null;
    }
    console.warn(
      "[ai/auto-organize] post-sync start failed",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
