import type { JobKind } from "@/lib/ai/jobs/types";

/**
 * Pure progress math for durable AI jobs.
 *
 * Everything here is deterministic and side-effect free so the UI can render a
 * truthful progress bar from a single snapshot, and the worker can compute the
 * same numbers when it writes them.
 */

/** Bookmarks handled by one routing step: one workflow checkpoint per 24 items. */
export const BOOKMARKS_PER_STEP = 24;

/** Concurrency for per-bookmark decision calls. Measured: 4 parallel ≈ 220 ms. */
export const DECISION_CONCURRENCY = 4;

/**
 * Fixed steps before a run's batches: auto-sort plans, materialises and
 * finalises; auto-tag has a single pass per batch and only finalises.
 */
const FIXED_STEPS: Record<JobKind, number> = { "auto-sort": 3, "auto-tag": 1 };

/** Split a job's ids into the batches one routing step consumes. */
export function stepBatches(ids: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let index = 0; index < ids.length; index += BOOKMARKS_PER_STEP) {
    batches.push(ids.slice(index, index + BOOKMARKS_PER_STEP) as string[]);
  }
  return batches;
}

export function totalStepCount(kind: JobKind, totalItems: number): number {
  return FIXED_STEPS[kind] + Math.ceil(Math.max(0, totalItems) / BOOKMARKS_PER_STEP);
}

/**
 * Progress as an integer percentage.
 *
 * Items dominate the number (they are the slow part); the remaining weight is
 * split across the plan and finalise stages so the bar still moves early.
 */
export function progressPercent(args: {
  processed: number;
  totalItems: number;
  stepIndex: number;
  totalSteps: number;
}): number {
  const { processed, totalItems, stepIndex, totalSteps } = args;
  if (totalItems <= 0) return 0;

  const itemShare = Math.min(processed / totalItems, 1) * 0.9;
  const stepShare = totalSteps > 0 ? Math.min(stepIndex / totalSteps, 1) * 0.1 : 0;
  return Math.min(100, Math.max(0, Math.round((itemShare + stepShare) * 100)));
}

/**
 * Curriculum sort key: level first (a learning path starts at the basics),
 * then the arrival rank within that level.
 */
export function curriculumOrder(level: number, rankWithinLevel: number): number {
  const safeLevel = Math.min(Math.max(Math.trunc(level), 0), 3);
  const safeRank = Math.min(Math.max(Math.trunc(rankWithinLevel), 0), 999);
  return safeLevel * 1000 + safeRank;
}

/** Map a Jev `score` question answer (0..1) onto the four curriculum rungs. */
export function levelFromScore(score: number): 0 | 1 | 2 | 3 {
  if (!Number.isFinite(score)) return 1;
  if (score < 0.25) return 0;
  if (score < 0.5) return 1;
  if (score < 0.75) return 2;
  return 3;
}

/** Human-facing step labels, keyed by the stable step id written to the job. */
export const STEP_LABELS: Record<JobKind, Record<string, string>> = {
  "auto-sort": {
    plan: "Studying your vault",
    materialise: "Creating folders",
    route: "Sorting bookmarks into a curriculum",
    finalize: "Finishing up",
  },
  "auto-tag": {
    tag: "Tagging bookmarks",
    finalize: "Finishing up",
  },
};

export function stepLabel(kind: JobKind, step: string): string {
  return STEP_LABELS[kind]?.[step] ?? "Working";
}

/** `mm:ss` elapsed time, capped display at 99 minutes. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.min(99, Math.floor(totalSeconds / 60));
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
