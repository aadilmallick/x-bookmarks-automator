import { describe, expect, it } from "vitest";
import { curriculumOrder, seedRanks } from "@/lib/ai/jobs/progress";

describe("seedRanks", () => {
  it("continues numbering after the highest row in each folder and level", () => {
    // Two bookmarks already at level 2 in f1, orders 2000 and 2003.
    expect(
      seedRanks([
        { folder_id: "f1", ai_level: 2, ai_order: 2000 },
        { folder_id: "f1", ai_level: 2, ai_order: 2003 },
      ]),
    ).toEqual({ "f1:2": 4 });
  });

  it("keeps levels and folders in separate counters", () => {
    expect(
      seedRanks([
        { folder_id: "f1", ai_level: 0, ai_order: 0 },
        { folder_id: "f1", ai_level: 1, ai_order: 1002 },
        { folder_id: "f2", ai_level: 1, ai_order: 1000 },
      ]),
    ).toEqual({ "f1:0": 1, "f1:1": 3, "f2:1": 1 });
  });

  it("counts the inbox separately from a folder", () => {
    expect(seedRanks([{ folder_id: null, ai_level: 3, ai_order: 3001 }])).toEqual({
      "inbox:3": 2,
    });
  });

  it("ignores rows with no order or no level", () => {
    expect(
      seedRanks([
        { folder_id: "f1", ai_level: null, ai_order: 2001 },
        { folder_id: "f1", ai_level: 2, ai_order: null },
      ]),
    ).toEqual({});
  });

  it("does not let a nonsense order produce a negative rank", () => {
    expect(seedRanks([{ folder_id: "f1", ai_level: 3, ai_order: -40 }])).toEqual({
      "f1:3": 1,
    });
  });

  it("agrees with curriculumOrder, so the next rank never collides", () => {
    const seeded = seedRanks([{ folder_id: "f1", ai_level: 2, ai_order: curriculumOrder(2, 7) }]);

    expect(curriculumOrder(2, seeded["f1:2"]!)).toBe(2008);
  });
});
