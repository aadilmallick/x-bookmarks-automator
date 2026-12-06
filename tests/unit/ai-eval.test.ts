import { describe, expect, it } from "vitest";
import {
  DEFAULT_TAG_THRESHOLDS,
  describeRunTelemetry,
  evaluateTagRun,
  tagBatchMetrics,
} from "@/lib/ai/eval";
import { addPhase, emptyTelemetry } from "@/lib/ai/telemetry";
import type { DigestBookmark } from "@/lib/ai/plan";
import type { TagBatch } from "@/lib/ai/tagger";

const bookmarks: DigestBookmark[] = Array.from({ length: 10 }, (_, index) => ({
  id: `b${index}`,
  author: "@ada",
  text: `post ${index}`,
  linkCount: 0,
  folder: null,
}));

function batch(assignments: Array<{ id: string; tags: string[] }>): TagBatch {
  return {
    assignments: assignments.map((assignment) => ({
      bookmarkId: assignment.id,
      tagNames: assignment.tags,
    })),
  };
}

describe("tagBatchMetrics", () => {
  it("measures coverage and tag density", () => {
    const metrics = tagBatchMetrics(
      batch([
        { id: "b0", tags: ["ai", "rag"] },
        { id: "b1", tags: ["ai"] },
      ]),
      bookmarks,
    );
    expect(metrics.bookmarks).toBe(10);
    expect(metrics.covered).toBe(2);
    expect(metrics.coverage).toBeCloseTo(0.2);
    expect(metrics.tags).toBe(3);
    expect(metrics.distinctTags).toBe(2);
    expect(metrics.tagsPerBookmark).toBeCloseTo(1.5);
    expect(metrics.distinctPerBookmark).toBe(1);
  });

  it("counts vocabulary reuse against the supplied vocabulary", () => {
    const metrics = tagBatchMetrics(
      batch([{ id: "b0", tags: ["ai", "brand-new"] }]),
      bookmarks,
      ["AI"],
    );
    expect(metrics.reusedTags).toBe(1);
    expect(metrics.newTags).toBe(1);
  });

  it("handles a skipped batch without dividing by zero", () => {
    const metrics = tagBatchMetrics(null, bookmarks);
    expect(metrics.covered).toBe(0);
    expect(metrics.tagsPerBookmark).toBe(0);
    expect(metrics.distinctPerBookmark).toBe(0);
  });
});

describe("evaluateTagRun", () => {
  it("passes a healthy batch", () => {
    const metrics = tagBatchMetrics(
      batch(
        bookmarks.map((bookmark, index) => ({
          id: bookmark.id,
          tags: index % 2 === 0 ? ["ai", "tools"] : ["ai"],
        })),
      ),
      bookmarks,
    );
    expect(evaluateTagRun(metrics)).toEqual([]);
  });

  it("fails when coverage drops", () => {
    const metrics = tagBatchMetrics(batch([{ id: "b0", tags: ["ai"] }]), bookmarks);
    expect(evaluateTagRun(metrics).join(" ")).toContain("coverage");
  });

  it("names vocabulary sprawl", () => {
    // The measured regression: 24 bookmarks producing 17 distinct tags.
    const many = Array.from({ length: 24 }, (_, index) => `b${index}`);
    const metrics = tagBatchMetrics(
      batch(many.map((id, index) => ({ id, tags: [`tag-${index}`, `other-${index}`] }))),
      many.map((id) => ({
        id,
        author: "@ada",
        text: "x",
        linkCount: 0,
        folder: null,
      })),
    );
    const failures = evaluateTagRun(metrics);
    expect(failures.join(" ")).toContain("vocabulary sprawl");
  });

  it("fails when too many tags are applied per bookmark", () => {
    const metrics = tagBatchMetrics(
      batch([{ id: "b0", tags: ["a", "b", "c", "d"] }]),
      [bookmarks[0]!],
    );
    expect(evaluateTagRun(metrics).join(" ")).toContain("too many tags");
  });

  it("can be tuned per prompt version", () => {
    const metrics = tagBatchMetrics(batch([{ id: "b0", tags: ["a"] }]), bookmarks);
    expect(
      evaluateTagRun(metrics, { ...DEFAULT_TAG_THRESHOLDS, minCoverage: 0.05 }),
    ).not.toContain("coverage 10% < 5%");
  });

  it("reports an empty batch", () => {
    expect(evaluateTagRun(tagBatchMetrics(null, []))).toEqual(["no bookmarks in the batch"]);
  });
});

describe("describeRunTelemetry", () => {
  it("summarises calls, time and phases", () => {
    const telemetry = addPhase(
      addPhase(emptyTelemetry("2026-01-01T00:00:00.000Z"), "plan", 2_000, 1),
      "route",
      20_000,
      24,
    );
    const report = describeRunTelemetry(telemetry);
    expect(report.calls).toBe(25);
    expect(report.ms).toBe(22_000);
    expect(report.phases).toBe("plan:1/2s route:24/20s");
  });
});
