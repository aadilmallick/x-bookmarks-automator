import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `finalizeStep` must never replace the job's `result` blob.
 *
 * A live run found the cost of replacing it: `createJob` records the scope, the
 * queued bookmark ids and `chargedItems` on that blob, and finalize overwrote it
 * with its own counts. Every finished preview then had no ids, so Apply answered
 * "That preview has no bookmarks to apply." — and every replayed apply lost its
 * `chargedItems: 0`, which made the budget charge the same bookmarks twice.
 *
 * These tests pin the merge, because the failure is invisible until someone
 * clicks Apply on a real preview.
 */

const updateJob = vi.fn<(jobId: string, patch: Record<string, unknown>) => Promise<void>>(
  async () => {},
);
const appendEvent = vi.fn(async () => {});
const isJobCanceled = vi.fn(async () => false);

vi.mock("@/lib/ai/jobs/store", () => ({
  updateJob,
  appendEvent,
  isJobCanceled,
  beginStep: vi.fn(),
  getJobAdmin: vi.fn(),
}));

const { finalizeStep } = await import("@/workflows/steps/organize");
type LoadedJob = import("@/workflows/steps/organize").LoadedJob;

const TELEMETRY = {
  phases: [],
  startedAt: "2026-12-06T22:46:40.000Z",
  finishedAt: "2026-12-06T22:46:55.000Z",
};

const UNDO = { bookmarks: [], folderIds: [], tagIds: [], tagLinks: [] };

function job(overrides: Partial<LoadedJob> = {}): LoadedJob {
  return {
    jobId: "job-1",
    userId: "user-1",
    kind: "auto-sort",
    totalItems: 6,
    ids: ["a", "b", "c", "d", "e", "f"],
    instruction: null,
    dryRun: true,
    plan: null,
    assignments: null,
    carried: {
      bookmarkIds: ["a", "b", "c", "d", "e", "f"],
      scope: { type: "selection", instruction: null },
      chargedItems: 6,
    },
    startedAt: "2026-12-06T22:46:40.000Z",
    ...overrides,
  };
}

function writtenResult(): Record<string, unknown> {
  const patch = updateJob.mock.calls.at(-1)?.[1];
  return (patch?.result as Record<string, unknown> | undefined) ?? {};
}

beforeEach(() => {
  updateJob.mockClear();
  appendEvent.mockClear();
  isJobCanceled.mockReset();
  isJobCanceled.mockResolvedValue(false);
});

describe("finalizeStep result merge", () => {
  it("keeps the scope, the queued ids and chargedItems on a finished preview", async () => {
    await finalizeStep({
      job: job(),
      plan: { summary: "Reuse four folders", folders: [], tags: [] },
      processed: 6,
      foldersCreated: 0,
      tagsCreated: 0,
      tagLinks: 0,
      canceled: false,
      totalSteps: 4,
      telemetry: TELEMETRY,
      undo: UNDO,
      preview: { kind: "auto-sort", bookmarks: 6, folders: [], tags: [], samples: [] },
      approvedPlan: { summary: "Reuse four folders", folders: [], tags: [] },
      assignments: [{ bookmarkId: "a", folder: "miscellaneous", level: 3, confidence: 0.6 }],
    });

    const result = writtenResult();
    expect(result.bookmarkIds).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(result.scope).toEqual({ type: "selection", instruction: null });
    // The preview paid for six bookmarks; its apply must be able to say so.
    expect(result.chargedItems).toBe(6);
    expect(result.preview).toBeTruthy();
    expect(result.processed).toBe(6);
  });

  it("keeps chargedItems: 0 on a replayed apply so the budget is not charged twice", async () => {
    await finalizeStep({
      job: job({
        dryRun: false,
        plan: { summary: "approved", folders: [], tags: [] },
        assignments: [{ bookmarkId: "a", folder: "miscellaneous", level: 3, confidence: 0.6 }],
        carried: {
          bookmarkIds: ["a", "b", "c", "d", "e", "f"],
          scope: { type: "selection", instruction: null },
          chargedItems: 0,
        },
      }),
      plan: {
        summary: "approved",
        folders: [{ id: "f1", name: "Miscellaneous", slug: "miscellaneous" }],
        tags: [],
      },
      processed: 6,
      foldersCreated: 1,
      tagsCreated: 0,
      tagLinks: 0,
      canceled: false,
      totalSteps: 4,
      telemetry: TELEMETRY,
      undo: UNDO,
      preview: null,
      approvedPlan: null,
      assignments: null,
    });

    const result = writtenResult();
    expect(result.chargedItems).toBe(0);
    expect(result.bookmarkIds).toHaveLength(6);
    expect(result.foldersCreated).toBe(1);
    expect(result.folders).toEqual(["Miscellaneous"]);
    // The plan and the decisions were only ever needed *during* the run; keeping
    // them in the finished row is the bulk of what the card would poll forever.
    expect(result).not.toHaveProperty("plan");
    expect(result).not.toHaveProperty("assignments");
  });

  it("lets the run's own counts win", async () => {
    await finalizeStep({
      job: job({ dryRun: false, carried: { chargedItems: 5 } }),
      plan: { summary: "", folders: [], tags: [] },
      processed: 1,
      foldersCreated: 0,
      tagsCreated: 0,
      tagLinks: 0,
      canceled: false,
      totalSteps: 4,
      telemetry: TELEMETRY,
      undo: UNDO,
      preview: null,
      approvedPlan: null,
      assignments: null,
    });

    const result = writtenResult();
    expect(result.processed).toBe(1);
    // A row written without the field keeps it absent, so `sumUsage` falls back
    // to `total_items` instead of billing it at zero.
    expect(result.chargedItems).toBe(5);
  });

  it("keeps the blob on a canceled run too", async () => {
    isJobCanceled.mockResolvedValue(true);

    await finalizeStep({
      job: job({ dryRun: false }),
      plan: { summary: "", folders: [], tags: [] },
      processed: 2,
      foldersCreated: 0,
      tagsCreated: 0,
      tagLinks: 0,
      canceled: false,
      totalSteps: 4,
      telemetry: TELEMETRY,
      undo: UNDO,
      preview: null,
      approvedPlan: null,
      assignments: null,
    });

    const result = writtenResult();
    expect(result.canceled).toBe(true);
    expect(result.chargedItems).toBe(6);
    expect(result.bookmarkIds).toHaveLength(6);
    expect(result.scope).toEqual({ type: "selection", instruction: null });
  });
});
