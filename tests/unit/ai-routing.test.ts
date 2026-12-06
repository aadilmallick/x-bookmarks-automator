import { describe, expect, it } from "vitest";
import {
  buildAssignment,
  describeResult,
  resolveFolderChoice,
  type RawRouteAnswers,
} from "@/lib/ai/routing";
import type { ResolvedFolder } from "@/lib/ai/plan";

const folders: ResolvedFolder[] = [
  { id: "f1", name: "SaaS marketing", slug: "saas-marketing" },
  { id: "f2", name: "AI/ML", slug: "ai-ml" },
  { id: "f3", name: "Grow on X", slug: "grow-on-x" },
];

describe("resolveFolderChoice", () => {
  it("matches a folder by name and reports its probability", () => {
    const result = resolveFolderChoice(
      { choice: "SaaS marketing", probabilities: { "SaaS marketing": 0.91, "AI/ML": 0.09 } },
      folders,
      null,
    );
    expect(result).toEqual({ folderId: "f1", confidence: 0.91 });
  });

  it("matches by id, because smaller models echo the id they were shown", () => {
    const result = resolveFolderChoice({ choice: "f2", probabilities: { "AI/ML": 0.8 } }, folders, null);
    expect(result.folderId).toBe("f2");
    expect(result.confidence).toBeCloseTo(0.8);
  });

  it("falls back to the most probable known folder for an unknown label", () => {
    const result = resolveFolderChoice(
      {
        choice: "Growth Hacking",
        probabilities: { "SaaS marketing": 0.62, "Grow on X": 0.3, "AI/ML": 0.08 },
      },
      folders,
      null,
    );
    expect(result.folderId).toBe("f1");
    expect(result.confidence).toBeCloseTo(0.62);
  });

  it("returns the fallback when nothing can be resolved", () => {
    expect(resolveFolderChoice(undefined, folders, "inbox")).toEqual({
      folderId: "inbox",
      confidence: 0,
    });
    expect(resolveFolderChoice({ choice: "nope" }, folders, null)).toEqual({
      folderId: null,
      confidence: 0,
    });
    expect(resolveFolderChoice({ choice: "SaaS marketing" }, [], "inbox")).toEqual({
      folderId: "inbox",
      confidence: 0,
    });
  });
});

describe("buildAssignment", () => {
  it("sorts into the chosen folder and derives the curriculum rung", () => {
    const answers: RawRouteAnswers = {
      folder: { choice: "AI/ML", probabilities: { "AI/ML": 0.95 } },
      level: { score: 0.81 },
    };

    expect(buildAssignment(answers, { folders })).toEqual({
      folderId: "f2",
      level: 3,
      confidence: 0.95,
    });
  });

  it("puts a bookmark at the middle of the path when the score is missing", () => {
    const assignment = buildAssignment({ folder: { choice: "AI/ML", probabilities: { "AI/ML": 0.9 } } }, { folders });

    expect(assignment.level).toBe(2);
  });

  it("uses the fallback folder when the model returns nothing usable", () => {
    const assignment = buildAssignment({}, { folders }, { fallbackFolderId: "inbox" });

    expect(assignment.folderId).toBe("inbox");
    // No score means "middle of the path" rather than "beginner".
    expect(assignment.level).toBe(2);
    expect(assignment.confidence).toBe(0);
  });
});

describe("describeResult", () => {
  it("reports what an auto-sort run did", () => {
    expect(
      describeResult({
        mode: "auto-sort",
        processed: 12,
        foldersCreated: 3,
        tagsCreated: 0,
        tagsApplied: 0,
      }),
    ).toBe("Sorted 12 bookmarks · 3 new folders");
  });

  it("reports what an auto-tag run did, singular where it should", () => {
    expect(
      describeResult({
        mode: "auto-tag",
        processed: 1,
        foldersCreated: 0,
        tagsCreated: 1,
        tagsApplied: 1,
      }),
    ).toBe("Tagged 1 bookmark · 1 tag link · 1 new tag");
  });

  it("stays readable with nothing to report", () => {
    expect(
      describeResult({ mode: "auto-tag", processed: 0, foldersCreated: 0, tagsCreated: 0, tagsApplied: 0 }),
    ).toBe("Tagged 0 bookmarks");
  });
});
