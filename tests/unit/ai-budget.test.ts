import { describe, expect, it } from "vitest";
import {
  DEFAULT_DAILY_BOOKMARKS,
  DEFAULT_DAILY_JOBS,
  describeBudget,
  evaluateBudget,
} from "@/lib/ai/jobs/budget";

describe("evaluateBudget", () => {
  it("allows a run that fits both limits", () => {
    const decision = evaluateBudget({ usage: { jobs: 3, items: 100 }, requestedItems: 50 });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBeNull();
  });

  it("blocks once the run count reaches the daily limit", () => {
    const decision = evaluateBudget({
      usage: { jobs: DEFAULT_DAILY_JOBS, items: 0 },
      requestedItems: 10,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("jobs");
  });

  it("counts the requested items against the bookmark allowance", () => {
    const decision = evaluateBudget({
      usage: { jobs: 1, items: DEFAULT_DAILY_BOOKMARKS - 10 },
      requestedItems: 11,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("items");
  });

  it("allows a run that lands exactly on the bookmark allowance", () => {
    const decision = evaluateBudget({
      usage: { jobs: 0, items: DEFAULT_DAILY_BOOKMARKS - 10 },
      requestedItems: 10,
    });
    expect(decision.allowed).toBe(true);
  });

  it("prefers the job reason when both limits are exhausted", () => {
    const decision = evaluateBudget({
      usage: { jobs: DEFAULT_DAILY_JOBS, items: DEFAULT_DAILY_BOOKMARKS },
      requestedItems: 1,
    });
    expect(decision.reason).toBe("jobs");
  });

  it("honours explicit limits and ignores negative requests", () => {
    const decision = evaluateBudget({
      usage: { jobs: 2, items: 5 },
      requestedItems: -10,
      jobLimit: 2,
      itemLimit: 100,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("jobs");
  });

  it("does not charge the bookmark allowance when the run spends none", () => {
    // A replayed apply reads its decisions back instead of asking the model.
    const decision = evaluateBudget({
      usage: { jobs: 4, items: DEFAULT_DAILY_BOOKMARKS },
      requestedItems: 300,
      chargeItems: false,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBeNull();
  });

  it("still blocks an uncharged run once the run count is spent", () => {
    const decision = evaluateBudget({
      usage: { jobs: DEFAULT_DAILY_JOBS, items: 0 },
      requestedItems: 300,
      chargeItems: false,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("jobs");
  });

  it("describes usage for the operator log", () => {
    const decision = evaluateBudget({ usage: { jobs: 2, items: 40 }, requestedItems: 5 });
    expect(describeBudget(decision)).toContain("2/");
    expect(describeBudget(decision)).toContain("24h");
  });
});
