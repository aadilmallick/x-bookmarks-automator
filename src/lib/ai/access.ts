import type { Profile } from "@/lib/types";

/**
 * The AI opt-out.
 *
 * A user who does not want their saved posts sent to a model needs a switch
 * that every surface honours, not a UI toggle that hides a button: the chat
 * endpoint, the job endpoint and the brief endpoint each check it server-side,
 * so a crafted request cannot reach the model either.
 */

export const AI_OPT_OUT_MESSAGE =
  "AI features are turned off for your account. Turn them back on in Settings to use this.";

/** Default-on: a missing or legacy profile is still allowed to use AI. */
export function isAiEnabled(profile: Pick<Profile, "ai_enabled"> | null | undefined): boolean {
  return profile?.ai_enabled !== false;
}

/** Opt-in automation: only an explicit true starts a job without a click. */
export function autoOrganizesAfterSync(
  profile: Pick<Profile, "auto_organize_after_sync"> | null | undefined,
): boolean {
  return profile?.auto_organize_after_sync === true;
}
