import { optionalEnv } from "@/lib/env";

/**
 * Daily AI budget per account.
 *
 * The single-job guard stops two runs at once; this stops a user (or a bug)
 * from running them back to back all day. Both limits are deliberately coarse:
 * a run count and a bookmark count, measured over a rolling 24 hours, so there
 * is no midnight reset to game and no per-model token accounting to trust.
 *
 * The numbers are configuration, not policy: `AI_DAILY_JOB_LIMIT` and
 * `AI_DAILY_BOOKMARK_LIMIT` exist so a deployment can tighten them without a
 * code change. `evaluateBudget` is pure, so the arithmetic is tested directly.
 */

export const BUDGET_WINDOW_HOURS = 24;
export const DEFAULT_DAILY_JOBS = 25;
export const DEFAULT_DAILY_BOOKMARKS = 1200;

function positiveInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(optionalEnv(name) ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function dailyJobLimit(): number {
  return positiveInt("AI_DAILY_JOB_LIMIT", DEFAULT_DAILY_JOBS);
}

export function dailyBookmarkLimit(): number {
  return positiveInt("AI_DAILY_BOOKMARK_LIMIT", DEFAULT_DAILY_BOOKMARKS);
}

/** What this account already spent inside the window. */
export interface BudgetUsage {
  jobs: number;
  items: number;
}

/** One row of the usage query, as the database returns it. */
export interface UsageRow {
  total_items: number | null;
  /** `result.chargedItems`: bookmarks the run was billed for. Absent on old rows. */
  chargedItems?: number | null;
}

/**
 * Sum a window of job rows into usage.
 *
 * `charged` is how many bookmarks the run was billed for, which is `0` for a
 * replayed apply: it writes the decisions a preview already paid for and makes
 * no model call, so counting its `total_items` would charge the same bookmarks
 * twice. Rows written before the field existed fall back to `total_items`.
 */
export function sumUsage(rows: readonly UsageRow[]): BudgetUsage {
  return rows.reduce<BudgetUsage>(
    (usage, row) => ({
      jobs: usage.jobs + 1,
      items: usage.items + (row.chargedItems ?? row.total_items ?? 0),
    }),
    { jobs: 0, items: 0 },
  );
}

export interface BudgetDecision {
  allowed: boolean;
  reason: "jobs" | "items" | null;
  usage: BudgetUsage;
  jobLimit: number;
  itemLimit: number;
}

/**
 * Decide whether one more run fits.
 *
 * The item check includes the run being requested: a 300-bookmark job on an
 * account with 1,000 of its 1,200 allowance left does not fit.
 */
export function evaluateBudget(args: {
  usage: BudgetUsage;
  requestedItems: number;
  jobLimit?: number;
  itemLimit?: number;
  /**
   * Charge `requestedItems` against the bookmark allowance (default `true`).
   *
   * A replayed apply turns this off: it writes the decisions a preview already
   * paid for and makes no model call, so refusing it over a bookmark allowance
   * it does not spend would be a lie. The run count still applies — the run and
   * its folder writes are real.
   */
  chargeItems?: boolean;
}): BudgetDecision {
  const jobLimit = args.jobLimit ?? dailyJobLimit();
  const itemLimit = args.itemLimit ?? dailyBookmarkLimit();
  const usage = args.usage;
  const requestedItems = Math.max(0, Math.trunc(args.requestedItems));
  const chargeItems = args.chargeItems ?? true;

  const jobsFull = usage.jobs >= jobLimit;
  const itemsFull = chargeItems && usage.items + requestedItems > itemLimit;

  return {
    allowed: !jobsFull && !itemsFull,
    reason: jobsFull ? "jobs" : itemsFull ? "items" : null,
    usage,
    jobLimit,
    itemLimit,
  };
}

/** One line for the operator log; never shown to the user verbatim. */
export function describeBudget(decision: BudgetDecision): string {
  return `${decision.usage.jobs}/${decision.jobLimit} runs, ${decision.usage.items}/${decision.itemLimit} bookmarks in ${BUDGET_WINDOW_HOURS}h`;
}
