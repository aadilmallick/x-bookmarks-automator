import { describe, expect, it } from "vitest";
import { buildPreview } from "@/lib/ai/jobs/preview";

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
