import { describe, expect, it } from "vitest";
import {
  buildPreview,
  PREVIEW_MAX_AGE_HOURS,
  pickResumablePreview,
  previewAgeHours,
  previewAppliedAt,
  previewIsStale,
} from "@/lib/ai/jobs/preview";
import type { AiJob, JobPreview } from "@/lib/ai/jobs/types";
import type { Json } from "@/lib/types";

const PLAN = {
  summary: "Two themes",
  folders: [
    { id: "folder-real", name: "AI research", slug: "ai-research" },
    { id: "preview:saas-marketing", name: "SaaS marketing", slug: "saas-marketing" },
  ],
  tags: [],
};

describe("buildPreview", () => {
  it("marks only folders that already existed as existing", () => {
    const preview = buildPreview({
      kind: "auto-sort",
      bookmarks: 24,
      plan: PLAN,
      folderCounts: { "folder-real": 7, "preview:saas-marketing": 9 },
      existingFolderIds: ["folder-real"],
      tagCounts: {},
      samples: [],
    });

    expect(preview.folders).toEqual([
      { name: "AI research", existing: true, count: 7 },
      { name: "SaaS marketing", existing: false, count: 9 },
    ]);
  });

  it("does not call a planned folder existing just because the run created nothing", () => {
    // The regression: a dry run creates no folders, so the preview used to read
    // "not created" as "already existed" and labelled every folder existing.
    const preview = buildPreview({
      kind: "auto-sort",
      bookmarks: 24,
      plan: PLAN,
      folderCounts: {},
      existingFolderIds: [],
      tagCounts: {},
      samples: [],
    });

    expect(preview.folders.map((folder) => folder.existing)).toEqual([false, false]);
  });

  it("counts folders by the id routing used, defaulting to zero", () => {
    const preview = buildPreview({
      kind: "auto-sort",
      bookmarks: 3,
      plan: PLAN,
      folderCounts: { "preview:saas-marketing": 3 },
      existingFolderIds: ["folder-real"],
      tagCounts: {},
      samples: [],
    });

    expect(preview.folders.map((folder) => folder.count)).toEqual([0, 3]);
  });

  it("sorts tags by count, then by name", () => {
    const preview = buildPreview({
      kind: "auto-tag",
      bookmarks: 10,
      plan: { summary: "", folders: [], tags: [] },
      folderCounts: {},
      existingFolderIds: [],
      tagCounts: { rag: 2, llm: 5, agents: 2 },
      samples: [],
    });

    expect(preview.tags).toEqual([
      { name: "llm", count: 5 },
      { name: "agents", count: 2 },
      { name: "rag", count: 2 },
    ]);
  });

  it("keeps the kind, bookmark total and samples", () => {
    const samples = [{ bookmarkId: "b1", folder: "AI research", tags: [] }];
    const preview = buildPreview({
      kind: "auto-sort",
      bookmarks: 24,
      plan: PLAN,
      folderCounts: {},
      existingFolderIds: [],
      tagCounts: {},
      samples,
    });

    expect(preview.kind).toBe("auto-sort");
    expect(preview.bookmarks).toBe(24);
    expect(preview.samples).toEqual(samples);
  });
});

// ---------------------------------------------------------------------------
// Resume + staleness
// ---------------------------------------------------------------------------

const NOW = Date.parse("2026-12-06T12:00:00.000Z");

function hoursAgo(hours: number): string {
  return new Date(NOW - hours * 3_600_000).toISOString();
}

const PREVIEW_BLOB: JobPreview = {
  kind: "auto-sort",
  bookmarks: 24,
  folders: [{ name: "AI research", existing: true, count: 24 }],
  tags: [],
  samples: [],
};

/** A finished auto-sort preview: the only shape the resume picker adopts. */
function previewJob(overrides: Partial<AiJob> = {}): AiJob {
  return {
    id: "preview-1",
    user_id: "user-1",
    kind: "auto-sort",
    status: "succeeded",
    step: "finalize",
    step_label: "Finishing up",
    step_index: 5,
    total_steps: 5,
    progress: 100,
    processed: 24,
    total_items: 24,
    message: "Preview ready — nothing was changed",
    result: { preview: PREVIEW_BLOB, bookmarkIds: ["b1", "b2"] } as unknown as Json,
    error: null,
    log: null,
    dry_run: true,
    run_id: null,
    created_at: hoursAgo(1),
    updated_at: hoursAgo(1),
    started_at: hoursAgo(1),
    finished_at: hoursAgo(1),
    ...overrides,
  };
}

describe("previewAgeHours", () => {
  it("measures from finished_at, not from when it was created", () => {
    const job = previewJob({ created_at: hoursAgo(5), finished_at: hoursAgo(2) });
    expect(previewAgeHours(job, NOW)).toBe(2);
  });

  it("falls back to created_at when finished_at is missing", () => {
    const job = previewJob({ created_at: hoursAgo(3), finished_at: null });
    expect(previewAgeHours(job, NOW)).toBe(3);
  });

  it("returns null rather than inventing an age", () => {
    expect(previewAgeHours(null, NOW)).toBeNull();
    expect(previewAgeHours({ created_at: "", finished_at: null }, NOW)).toBeNull();
    expect(previewAgeHours({ created_at: "not a date", finished_at: null }, NOW)).toBeNull();
  });

  it("reads a future timestamp as brand new", () => {
    const job = previewJob({ finished_at: new Date(NOW + 3_600_000).toISOString() });
    expect(previewAgeHours(job, NOW)).toBe(0);
  });
});

describe("previewIsStale", () => {
  it("allows a preview exactly at the limit", () => {
    const job = previewJob({ finished_at: new Date(NOW - PREVIEW_MAX_AGE_HOURS * 3_600_000).toISOString() });
    expect(previewIsStale(job, NOW)).toBe(false);
  });

  it("refuses a preview past the limit", () => {
    const job = previewJob({
      finished_at: new Date(NOW - PREVIEW_MAX_AGE_HOURS * 3_600_000 - 1).toISOString(),
    });
    expect(previewIsStale(job, NOW)).toBe(true);
  });

  it("treats an unreadable timestamp as fresh, so paid work is never stranded", () => {
    expect(previewIsStale({ created_at: "", finished_at: null }, NOW)).toBe(false);
  });
});

describe("previewAppliedAt", () => {
  it("reads the marker the apply writes", () => {
    const job = previewJob({
      result: { preview: PREVIEW_BLOB, appliedAt: hoursAgo(1), appliedJobId: "run-9" } as unknown as Json,
    });
    expect(previewAppliedAt(job)).toBe(hoursAgo(1));
  });

  it("ignores a missing or malformed marker", () => {
    expect(previewAppliedAt(previewJob())).toBeNull();
    expect(previewAppliedAt(null)).toBeNull();
    expect(previewAppliedAt(previewJob({ result: { appliedAt: 42 } as unknown as Json }))).toBeNull();
  });
});

describe("pickResumablePreview", () => {
  it("returns null when there is nothing to resume", () => {
    expect(pickResumablePreview([])).toBeNull();
    expect(pickResumablePreview(null)).toBeNull();
    expect(pickResumablePreview(undefined)).toBeNull();
  });

  it("picks the newest applicable preview, whatever the input order", () => {
    const older = previewJob({ id: "older", created_at: hoursAgo(4), finished_at: hoursAgo(4) });
    const newer = previewJob({ id: "newer", created_at: hoursAgo(1), finished_at: hoursAgo(1) });
    expect(pickResumablePreview([older, newer], NOW)?.id).toBe("newer");
    expect(pickResumablePreview([newer, older], NOW)?.id).toBe("newer");
  });

  it("ignores a real run, even one that somehow carries a preview blob", () => {
    const real = previewJob({ id: "real", dry_run: false });
    expect(pickResumablePreview([real], NOW)).toBeNull();
  });

  it("ignores previews that did not succeed", () => {
    for (const status of ["failed", "canceled", "running", "queued"] as const) {
      expect(pickResumablePreview([previewJob({ status })], NOW)).toBeNull();
    }
  });

  it("ignores a dry run that stored no preview", () => {
    expect(pickResumablePreview([previewJob({ result: null })], NOW)).toBeNull();
    expect(
      pickResumablePreview([previewJob({ result: { bookmarkIds: [] } as unknown as Json })], NOW),
    ).toBeNull();
  });

  it("ignores a preview that lost the ids it decided for", () => {
    // Exactly what the pre-fix `finalizeStep` left behind: a preview blob, no
    // ids. Resuming it would offer an Apply that can only answer 409.
    const lost = previewJob({ result: { preview: PREVIEW_BLOB } as unknown as Json });
    expect(pickResumablePreview([lost], NOW)).toBeNull();
  });

  it("never resumes an undone or already applied preview", () => {
    const undone = previewJob({
      id: "undone",
      result: { preview: PREVIEW_BLOB, undoneAt: hoursAgo(1) } as unknown as Json,
    });
    const applied = previewJob({
      id: "applied",
      result: { preview: PREVIEW_BLOB, appliedAt: hoursAgo(1) } as unknown as Json,
    });
    expect(pickResumablePreview([undone, applied], NOW)).toBeNull();
  });

  it("skips a stale preview instead of offering an Apply that would be refused", () => {
    const stale = previewJob({
      id: "stale",
      created_at: hoursAgo(30),
      finished_at: hoursAgo(30),
    });
    const fresh = previewJob({ id: "fresh" });
    expect(pickResumablePreview([stale], NOW)).toBeNull();
    expect(pickResumablePreview([stale, fresh], NOW)?.id).toBe("fresh");
  });
});
