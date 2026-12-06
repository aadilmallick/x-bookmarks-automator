import { describe, expect, it } from "vitest";
import {
  bookmarkDigest,
  coercePlan,
  foldersToCreate,
  normalizePlan,
  tagsToCreate,
  type ExistingFolder,
  type ExistingTag,
} from "@/lib/ai/plan";
import {
  BOOKMARKS_PER_STEP,
  curriculumOrder,
  formatElapsed,
  levelFromScore,
  progressPercent,
  stepBatches,
  totalStepCount,
} from "@/lib/ai/jobs/progress";

const validPlan = {
  summary: "Three themes: cold outreach, audience growth, retrieval.",
  folders: [
    {
      name: "  SaaS marketing  ",
      description: "Demand gen, cold email, ads.",
      color: "#6366f1",
      rationale: "Everything about selling.",
    },
    {
      name: "SaaS Marketing",
      description: "Duplicate by slug.",
      color: "#6366f1",
      rationale: null,
    },
    { name: "AI/ML", description: "Models and retrieval.", color: "#0ea5e9", rationale: null },
  ],
  tags: [
    { name: "Cold Email", description: "outbound sequences" },
    { name: "cold-email", description: "duplicate" },
    { name: "RAG", description: "retrieval augmented generation" },
  ],
};

describe("normalizePlan", () => {
  it("trims names and drops duplicates by slug", () => {
    const plan = normalizePlan(validPlan);
    expect(plan).not.toBeNull();
    expect(plan?.folders.map((folder) => folder.name)).toEqual(["SaaS marketing", "AI/ML"]);
    // Tags keep the model's spelling; only duplicates are removed.
    expect(plan?.tags.map((tag) => tag.name)).toEqual(["Cold Email", "RAG"]);
  });

  it("rejects a plan with an invalid colour", () => {
    expect(
      normalizePlan({
        ...validPlan,
        folders: [{ ...validPlan.folders[0], color: "indigo" }],
      }),
    ).toBeNull();
  });

  it("rejects an empty summary and non-object input", () => {
    expect(normalizePlan({ ...validPlan, summary: "" })).toBeNull();
    expect(normalizePlan("not a plan")).toBeNull();
    expect(normalizePlan(null)).toBeNull();
  });

  it("caps folders at ten and tags at eighteen", () => {
    // 12 folders / 24 tags is the schema ceiling; the normaliser is stricter.
    const plan = normalizePlan({
      summary: "many",
      folders: Array.from({ length: 12 }, (_, index) => ({
        name: `Folder ${index}`,
        description: "d",
        color: "#6366f1",
        rationale: null,
      })),
      tags: Array.from({ length: 24 }, (_, index) => ({ name: `tag-${index}`, description: "d" })),
    });

    expect(plan?.folders).toHaveLength(10);
    expect(plan?.tags).toHaveLength(18);
  });

  it("throws away folder names that slug to nothing", () => {
    const plan = normalizePlan({
      summary: "s",
      folders: [{ name: "!!!", description: "d", color: "#6366f1", rationale: null }],
      tags: [],
    });
    expect(plan?.folders).toEqual([]);
  });
});

describe("coercePlan", () => {
  it("fills in a missing colour, description and rationale instead of rejecting the plan", () => {
    const plan = coercePlan({
      summary: "Reuse what exists",
      folders: [{ name: "Grow on X" }, { name: "AI/ML", color: "nope" }],
      tags: null,
    });

    expect(plan).not.toBeNull();
    expect(plan?.folders.map((folder) => folder.name)).toEqual(["Grow on X", "AI/ML"]);
    expect(plan?.folders[0]?.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(plan?.folders[0]?.rationale).toBeNull();
    expect(plan?.folders[0]?.description.length).toBeGreaterThan(0);
    expect(plan?.folders[1]?.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(plan?.tags).toEqual([]);
  });

  it("keeps a valid colour the model chose", () => {
    const plan = coercePlan({
      summary: "s",
      folders: [{ name: "SaaS marketing", color: "#123456", description: "Outbound." }],
      tags: [{ name: "Cold Email", description: "Sequences." }],
    });
    expect(plan?.folders[0]?.color).toBe("#123456");
    expect(plan?.folders[0]?.description).toBe("Outbound.");
    expect(plan?.tags[0]?.name).toBe("Cold Email");
  });

  it("drops nameless entries and survives junk", () => {
    expect(
      coercePlan({ summary: "s", folders: [{ name: "   " }, null, { name: "AI tools" }], tags: [] })?.folders.map(
        (folder) => folder.name,
      ),
    ).toEqual(["AI tools"]);
    expect(coercePlan(null)).toBeNull();
    expect(coercePlan("nope")).toBeNull();
    expect(coercePlan({ folders: "not an array" })).toBeNull();
  });
});

describe("plan diffs", () => {
  const existingFolders: ExistingFolder[] = [
    { id: "f1", name: "SaaS Marketing", slug: "saas-marketing", ai_description: null },
  ];
  const existingTags: ExistingTag[] = [{ id: "t1", name: "Cold Email", slug: "cold-email" }];

  it("only proposes folders that do not exist yet", () => {
    const plan = normalizePlan(validPlan);
    expect(plan).not.toBeNull();
    expect(foldersToCreate(plan!, existingFolders).map((folder) => folder.name)).toEqual(["AI/ML"]);
  });

  it("only proposes tags that do not exist yet", () => {
    const plan = normalizePlan(validPlan);
    expect(plan).not.toBeNull();
    expect(tagsToCreate(plan!, existingTags).map((tag) => tag.name)).toEqual(["RAG"]);
  });
});

describe("bookmarkDigest", () => {
  const bookmarks = [
    {
      id: "b1",
      author_handle: "ada",
      full_text: "Line one\n\n  line two with   extra   spaces",
      external_urls: [{ url: "https://example.com" }],
      folder_id: "f1",
    },
    {
      id: "b2",
      author_handle: "grace",
      full_text: "x".repeat(500),
      external_urls: [],
      folder_id: null,
    },
  ];

  it("squeezes whitespace, caps length and resolves the folder name", () => {
    const digest = bookmarkDigest(bookmarks, [{ id: "f1", name: "AI/ML" }], { maxChars: 40 });
    expect(digest[0]).toEqual({
      id: "b1",
      author: "@ada",
      text: "Line one line two with extra spaces",
      linkCount: 1,
      folder: "AI/ML",
    });
    expect(digest[1]?.text).toHaveLength(40);
    expect(digest[1]?.folder).toBeNull();
  });

  it("respects the limit", () => {
    expect(bookmarkDigest(bookmarks, [], { limit: 1 })).toHaveLength(1);
  });
});

describe("curriculum ordering", () => {
  it("maps a score onto the four rungs", () => {
    expect(levelFromScore(0)).toBe(0);
    expect(levelFromScore(0.24)).toBe(0);
    expect(levelFromScore(0.25)).toBe(1);
    expect(levelFromScore(0.49)).toBe(1);
    expect(levelFromScore(0.5)).toBe(2);
    expect(levelFromScore(0.74)).toBe(2);
    expect(levelFromScore(0.75)).toBe(3);
    expect(levelFromScore(1)).toBe(3);
  });

  it("treats a missing or broken score as 'foundations'", () => {
    expect(levelFromScore(Number.NaN)).toBe(1);
    expect(levelFromScore(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("sorts by level before arrival rank", () => {
    expect(curriculumOrder(0, 3)).toBeLessThan(curriculumOrder(1, 0));
    expect(curriculumOrder(2, 5)).toBe(2005);
  });

  it("clamps out-of-range input", () => {
    expect(curriculumOrder(9, 5000)).toBe(3999);
    expect(curriculumOrder(-2, -5)).toBe(0);
  });
});

describe("job progress math", () => {
  it("counts steps from the item count, per job kind", () => {
    // auto-sort: plan + materialise + finalise, plus one step per batch.
    expect(totalStepCount("auto-sort", 0)).toBe(3);
    expect(totalStepCount("auto-sort", 1)).toBe(4);
    expect(totalStepCount("auto-sort", BOOKMARKS_PER_STEP * 3)).toBe(6);
    expect(totalStepCount("auto-sort", BOOKMARKS_PER_STEP * 3 + 1)).toBe(7);

    // auto-tag has no plan or materialise step: batches plus finalise.
    expect(totalStepCount("auto-tag", 0)).toBe(1);
    expect(totalStepCount("auto-tag", 1)).toBe(2);
    expect(totalStepCount("auto-tag", BOOKMARKS_PER_STEP * 3)).toBe(4);
  });

  it("never reports less than 0 or more than 100 percent", () => {
    expect(progressPercent({ processed: 0, totalItems: 0, stepIndex: 0, totalSteps: 0 })).toBe(0);
    expect(progressPercent({ processed: 10, totalItems: 10, stepIndex: 4, totalSteps: 4 })).toBe(100);
    expect(progressPercent({ processed: 50, totalItems: 10, stepIndex: 9, totalSteps: 4 })).toBe(100);
    expect(progressPercent({ processed: -3, totalItems: 10, stepIndex: 0, totalSteps: 4 })).toBe(0);
  });

  it("advances monotonically as items are processed", () => {
    const values = [0, 5, 10, 20].map((processed) =>
      progressPercent({ processed, totalItems: 20, stepIndex: 2, totalSteps: 6 }),
    );
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it("splits ids into one batch per routing step, in order", () => {
    const ids = Array.from({ length: BOOKMARKS_PER_STEP + 5 }, (_, index) => `id-${index}`);
    const batches = stepBatches(ids);

    expect(batches.map((batch) => batch.length)).toEqual([BOOKMARKS_PER_STEP, 5]);
    expect(batches.flat()).toEqual(ids);
    expect(stepBatches([])).toEqual([]);
  });

  it("formats elapsed time as mm:ss within bounds", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(-1_000)).toBe("00:00");
    expect(formatElapsed(65_000)).toBe("01:05");
    expect(formatElapsed(100 * 60 * 60 * 1000)).toBe("99:00");
    expect(formatElapsed(60 * 60 * 1000)).toBe("60:00");
  });
});
