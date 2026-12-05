import type { Profile, SubscriptionStatus } from "@/lib/types";

/**
 * Plan limits.
 *
 * The Pro tier is $5/month, and every X bookmark read costs real money on the
 * pay-per-use X API. These caps are what keep the price sustainable:
 *
 *  - Free: 1 connection, 100 stored bookmarks, no AI triage.
 *  - Pro (platform app): unlimited connections, 800 bookmarks per sync run.
 *  - Pro (BYO X app): the user pays X directly, so no platform read cap.
 */
export const PLAN_LIMITS = {
  free: {
    maxConnections: 1,
    maxBookmarksStored: 100,
    maxBookmarksPerSync: 100,
    aiCategorize: false,
    mediaArchive: false,
  },
  pro: {
    maxConnections: Infinity,
    maxBookmarksStored: Infinity,
    maxBookmarksPerSync: 800,
    aiCategorize: true,
    mediaArchive: true,
  },
} as const;

export type PlanLimits = (typeof PLAN_LIMITS)["free"] | (typeof PLAN_LIMITS)["pro"];

export function isActiveSubscription(profile: Pick<Profile, "subscription_status" | "subscription_tier"> | null): boolean {
  if (!profile) return false;
  return profile.subscription_status === "active" && profile.subscription_tier === "pro";
}

export function limitsFor(profile: Pick<Profile, "subscription_status" | "subscription_tier"> | null): PlanLimits {
  return isActiveSubscription(profile) ? PLAN_LIMITS.pro : PLAN_LIMITS.free;
}

/**
 * Stripe statuses that grant Pro access.
 * `past_due` keeps access during Stripe's retry window so a failed card does
 * not instantly lock a paying user out of their own archive.
 */
export function tierForStatus(status: SubscriptionStatus): "free" | "pro" {
  return status === "active" || status === "past_due" ? "pro" : "free";
}

/**
 * How many bookmarks a single sync may write, accounting for the stored quota.
 * Returns 0 when the account is already at its cap.
 */
export function syncBudget(args: {
  limits: PlanLimits;
  storedCount: number;
  authMode: "platform" | "byo";
}): number {
  const { limits, storedCount, authMode } = args;
  const remainingStored = limits.maxBookmarksStored - storedCount;
  if (remainingStored <= 0) return 0;

  // BYO connections bill the user's own X developer account, so only the
  // platform-app margin cap is waived; the stored quota still applies.
  const perSync = authMode === "byo" ? Number.MAX_SAFE_INTEGER : limits.maxBookmarksPerSync;
  return Math.min(perSync, remainingStored);
}
