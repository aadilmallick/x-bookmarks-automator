import { describe, expect, it } from "vitest";
import { readAssignments, replayTargets } from "@/lib/ai/jobs/assignments";

const FOLDERS = [
  { id: "folder-real", slug: "ai-research" },
  { id: "folder-new", slug: "saas-marketing" },
];

describe("readAssignments", () => {
  it("returns null for a missing or non-array blob", () => {
    expect(readAssignments(undefined)).toBeNull();
    expect(readAssignments(null)).toBeNull();
    expect(readAssignments({ bookmarkId: "b1" })).toBeNull();
    expect(readAssignments([])).toBeNull();
  });

  it("keeps a valid decision, including the inbox", () => {
    expect(
      readAssignments([
        { bookmarkId: "b1", folder: "ai-research", level: 2, confidence: 0.81 },
        { bookmarkId: "b2", folder: null, level: 0, confidence: 0 },
      ]),
    ).toEqual([
      { bookmarkId: "b1", folder: "ai-research", level: 2, confidence: 0.81 },
      { bookmarkId: "b2", folder: null, level: 0, confidence: 0 },
    ]);
  });

  it("drops entries a write could not be planned from", () => {
    const assignments = readAssignments([
      { bookmarkId: "b1", folder: "ai-research", level: 1, confidence: 0.5 },
      { bookmarkId: "", folder: "ai-research", level: 1, confidence: 0.5 },
      { bookmarkId: "b2", folder: 42, level: 1, confidence: 0.5 },
      { bookmarkId: "b3", folder: "ai-research", level: "high", confidence: 0.5 },
      { bookmarkId: "b4", folder: "ai-research", level: 1, confidence: Number.NaN },
      "nonsense",
    ]);

    expect(assignments?.map((item) => item.bookmarkId)).toEqual(["b1"]);
  });

  it("clamps level and confidence into their real domains", () => {
    expect(
      readAssignments([
        { bookmarkId: "b1", folder: null, level: 9, confidence: 1.4 },
        { bookmarkId: "b2", folder: null, level: -2, confidence: -0.3 },
      ]),
    ).toEqual([
      { bookmarkId: "b1", folder: null, level: 3, confidence: 1 },
      { bookmarkId: "b2", folder: null, level: 0, confidence: 0 },
    ]);
  });

  it("keeps the first decision for a bookmark, so nothing is written twice", () => {
    const assignments = readAssignments([
      { bookmarkId: "b1", folder: "ai-research", level: 0, confidence: 0.4 },
      { bookmarkId: "b1", folder: "saas-marketing", level: 3, confidence: 0.9 },
    ]);

    expect(assignments).toEqual([
      { bookmarkId: "b1", folder: "ai-research", level: 0, confidence: 0.4 },
    ]);
  });
});

describe("replayTargets", () => {
  it("resolves a preview slug onto the id the apply created", () => {
    const { targets, unresolvedFolders } = replayTargets({
      assignments: [
        { bookmarkId: "b1", folder: "saas-marketing", level: 2, confidence: 0.7 },
        { bookmarkId: "b2", folder: "ai-research", level: 1, confidence: 0.6 },
        { bookmarkId: "b3", folder: null, level: 0, confidence: 0 },
      ],
      folders: FOLDERS,
    });

    expect(targets).toEqual([
      { bookmarkId: "b1", folderId: "folder-new", level: 2, confidence: 0.7 },
      { bookmarkId: "b2", folderId: "folder-real", level: 1, confidence: 0.6 },
      { bookmarkId: "b3", folderId: null, level: 0, confidence: 0 },
    ]);
    expect(unresolvedFolders).toEqual([]);
  });

  it("preserves the preview's order, which is what fixes ai_order", () => {
    const { targets } = replayTargets({
      assignments: [
        { bookmarkId: "c", folder: "ai-research", level: 1, confidence: 0.5 },
        { bookmarkId: "a", folder: "ai-research", level: 1, confidence: 0.5 },
        { bookmarkId: "b", folder: "ai-research", level: 1, confidence: 0.5 },
      ],
      folders: FOLDERS,
    });

    expect(targets.map((target) => target.bookmarkId)).toEqual(["c", "a", "b"]);
  });

  it("reports a folder the approved plan does not have instead of guessing", () => {
    const { targets, unresolvedFolders } = replayTargets({
      assignments: [
        { bookmarkId: "b1", folder: "retired-theme", level: 1, confidence: 0.5 },
        { bookmarkId: "b2", folder: "ai-research", level: 1, confidence: 0.5 },
      ],
      folders: FOLDERS,
    });

    expect(targets.map((target) => target.bookmarkId)).toEqual(["b2"]);
    expect(unresolvedFolders).toEqual(["retired-theme"]);
  });
});
