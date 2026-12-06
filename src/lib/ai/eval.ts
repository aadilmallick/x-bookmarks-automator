import type { DigestBookmark } from "@/lib/ai/plan";
import type { TagBatch } from "@/lib/ai/tagger";
import type { RunTelemetry } from "@/lib/ai/telemetry";
import { totalCalls, totalMs } from "@/lib/ai/telemetry";

/**
 * Offline scoring for the AI pipelines.
 *
 * The unit suite proves the code is correct; it cannot tell you whether a
 * prompt change made the output better. These functions turn one run's output
 * into a few numbers that are cheap to compare across prompt versions:
 *
 *   - coverage: how many bookmarks the run actually labelled;
 *   - distinct tags per bookmark: vocabulary sprawl, the failure mode where
 *     every bookmark invents its own tag;
 *   - reuse: how much of the assignment used the existing vocabulary.
 *
 * They are pure and take already-validated output, so the same maths scores a
 * recorded run (in tests) and a live one (`scripts/ai-eval.ts`).
 */

export interface TagRunMetrics {
  bookmarks: number;
  covered: number;
  coverage: number;
  assignments: number;
  tags: number;
  distinctTags: number;
  tagsPerBookmark: number;
  distinctPerBookmark: number;
  averageTagsPerBookmark: number;
  reusedTags: number;
  newTags: number;
}

export function tagBatchMetrics(
  batch: TagBatch | null,
  bookmarks: readonly DigestBookmark[],
  vocabulary: readonly string[] = [],
): TagRunMetrics {
  const known = new Set(vocabulary.map((name) => name.toLowerCase()));
  const coveredIds = new Set<string>();
  const slugs = new Set<string>();
  let assignments = 0;
  let tagLinks = 0;
  let reused = 0;
  let created = 0;

  for (const assignment of batch?.assignments ?? []) {
    coveredIds.add(assignment.bookmarkId);
    assignments += 1;
    for (const name of assignment.tagNames) {
      const key = name.toLowerCase();
      if (!slugs.has(key)) {
        slugs.add(key);
        if (known.has(key)) reused += 1;
        else created += 1;
      }
      tagLinks += 1;
    }
  }

  const bookmarksInBatch = bookmarks.length;
  const coverage = bookmarksInBatch > 0 ? coveredIds.size / bookmarksInBatch : 0;

  return {
    bookmarks: bookmarksInBatch,
    covered: coveredIds.size,
    coverage,
    assignments,
    tags: tagLinks,
    distinctTags: slugs.size,
    tagsPerBookmark: assignments > 0 ? tagLinks / assignments : 0,
    distinctPerBookmark: assignments > 0 ? slugs.size / assignments : 0,
    averageTagsPerBookmark: assignments > 0 ? tagLinks / assignments : 0,
    reusedTags: reused,
    newTags: created,
  };
}

/**
 * Thresholds a healthy batch clears.
 *
 * `maxDistinctPerBookmark` is the important one: 24 bookmarks producing 17
 * distinct tags is sprawl, and it makes tags useless for filtering.
 */
export interface TagRunThresholds {
  minCoverage: number;
  maxDistinctPerBookmark: number;
  minTagsPerBookmark: number;
  maxTagsPerBookmark: number;
}

export const DEFAULT_TAG_THRESHOLDS: TagRunThresholds = {
  minCoverage: 0.9,
  maxDistinctPerBookmark: 0.6,
  minTagsPerBookmark: 1,
  maxTagsPerBookmark: 3,
};

/** Named failures, so a report says what regressed rather than just "bad". */
export function evaluateTagRun(
  metrics: TagRunMetrics,
  thresholds: TagRunThresholds = DEFAULT_TAG_THRESHOLDS,
): string[] {
  const failures: string[] = [];
  if (metrics.bookmarks === 0) return ["no bookmarks in the batch"];

  if (metrics.coverage < thresholds.minCoverage) {
    failures.push(
      `coverage ${(metrics.coverage * 100).toFixed(0)}% < ${(thresholds.minCoverage * 100).toFixed(0)}%`,
    );
  }
  if (metrics.distinctPerBookmark > thresholds.maxDistinctPerBookmark) {
    failures.push(
      `vocabulary sprawl: ${metrics.distinctTags} tags for ${metrics.assignments} bookmarks`,
    );
  }
  if (metrics.tagsPerBookmark < thresholds.minTagsPerBookmark) {
    failures.push(`too few tags per bookmark (${metrics.tagsPerBookmark.toFixed(2)})`);
  }
  if (metrics.tagsPerBookmark > thresholds.maxTagsPerBookmark) {
    failures.push(`too many tags per bookmark (${metrics.tagsPerBookmark.toFixed(2)})`);
  }
  return failures;
}

export interface RunReport {
  calls: number;
  ms: number;
  phases: string;
}

/** One line of run telemetry for an eval report or the job card. */
export function describeRunTelemetry(telemetry: RunTelemetry): RunReport {
  return {
    calls: totalCalls(telemetry),
    ms: totalMs(telemetry),
    phases: telemetry.phases
      .map((phase) => `${phase.phase}:${phase.calls}/${Math.round(phase.ms / 1000)}s`)
      .join(" "),
  };
}
