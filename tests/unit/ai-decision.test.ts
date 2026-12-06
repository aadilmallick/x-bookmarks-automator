import { beforeEach, describe, expect, it, vi } from "vitest";
import { DECISION_CONCURRENCY } from "@/lib/ai/jobs/progress";
import type { DigestBookmark, ResolvedPlan } from "@/lib/ai/plan";
import { DECISION_TIMEOUT_MS, routeBookmarkBatch } from "@/lib/ai/decision";

/**
 * The routing path's two failure shapes, pinned.
 *
 * `decide` is the SDK, so these tests assert the contract *this* module owns:
 * every call is bounded (one retry, an abort signal from a finite constant), a
 * single failed bookmark never discards the rest of the batch, and the
 * concurrency ceiling still holds. What the SDK does inside a retry is its own
 * behaviour, not something worth re-testing here.
 */

const { decideMock } = vi.hoisted(() => ({ decideMock: vi.fn() }));

vi.mock("ai", () => ({ experimental_decide: decideMock }));
// The real module reads the model id from the environment; the value is
// irrelevant because the SDK call itself is mocked.
vi.mock("@/lib/env", () => ({ decisionModelId: () => "test-decision-model" }));

const PLAN = {
  summary: "",
  folders: [{ id: "f1", name: "Research", slug: "research" }],
  tags: [],
} as ResolvedPlan;

function bookmark(id: string): DigestBookmark {
  return { id, author: "@someone", text: `note about ${id}`, linkCount: 0, folder: null };
}

/** One decision response, in the shape `buildAssignment` reads. */
function answer(choice = "Research", score = 0.7) {
  return {
    answers: {
      folder: { type: "choice" as const, choice, probabilities: { [choice]: 0.9 } },
      level: { type: "score" as const, score, probabilities: {} },
    },
    usage: { inputTokens: 120, outputTokens: 6, totalTokens: 126 },
    warnings: [],
    rounding: undefined,
  };
}

describe("routeBookmarkBatch", () => {
  beforeEach(() => {
    decideMock.mockReset();
  });

  it("bounds every decision with a timeout and a single retry", async () => {
    decideMock.mockResolvedValue(answer());

    const [routed] = await routeBookmarkBatch({ bookmarks: [bookmark("b1")], plan: PLAN });
    const call = decideMock.mock.calls[0]?.[0] as Record<string, unknown>;

    expect(call.maxRetries).toBe(1);
    expect(call.abortSignal).toBeInstanceOf(AbortSignal);
    // A signal that is already aborted, or a hand-rolled race promising one,
    // would both pass an instanceof check — so pin the constant's range too.
    expect((call.abortSignal as AbortSignal).aborted).toBe(false);
    expect(DECISION_TIMEOUT_MS).toBeGreaterThan(0);
    expect(DECISION_TIMEOUT_MS).toBeLessThanOrEqual(60_000);
    expect(call.model).toBe("test-decision-model");

    // The answers still map onto a real write.
    expect(routed?.assignment).toEqual({ folderId: "f1", level: 2, confidence: 0.9 });
  });

  it("keeps the other bookmarks when one decision fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    decideMock.mockImplementation(async ({ state }: { state: unknown }) => {
      if (JSON.stringify(state).includes("b2")) throw new Error("provider fell over");
      return answer();
    });

    const routed = await routeBookmarkBatch({
      bookmarks: [bookmark("b1"), bookmark("b2"), bookmark("b3")],
      plan: PLAN,
    });

    expect(routed.map((item) => item.bookmarkId).sort()).toEqual(["b1", "b3"]);
    // The skipped item is traceable, not silent.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[1])).toBe("b2");
  });

  it("reports the tokens the provider reported", async () => {
    decideMock.mockResolvedValue(answer());

    const [routed] = await routeBookmarkBatch({ bookmarks: [bookmark("b1")], plan: PLAN });
    expect(routed?.tokens).toEqual({ input: 120, output: 6 });
  });

  it("leaves tokens absent when the provider stays quiet", async () => {
    decideMock.mockResolvedValue({
      ...answer(),
      usage: { inputTokens: undefined, outputTokens: undefined, totalTokens: undefined },
    });

    const [routed] = await routeBookmarkBatch({ bookmarks: [bookmark("b1")], plan: PLAN });
    // Absent, not a made-up zero: telemetry must not claim a call was free.
    expect(routed?.tokens).toBeUndefined();
  });

  it("never runs more than DECISION_CONCURRENCY decisions at once", async () => {
    let inFlight = 0;
    let peak = 0;

    decideMock.mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return answer();
    });

    const bookmarks = Array.from({ length: 9 }, (_, index) => bookmark(`b${index}`));
    const routed = await routeBookmarkBatch({ bookmarks, plan: PLAN });

    expect(routed).toHaveLength(9);
    expect(peak).toBeLessThanOrEqual(DECISION_CONCURRENCY);
    // A serial loop would also satisfy the ceiling; this proves it is pooled.
    expect(peak).toBeGreaterThan(1);
  });

  it("asks nothing when the plan has no folders", async () => {
    const routed = await routeBookmarkBatch({
      bookmarks: [bookmark("b1")],
      plan: { summary: "", folders: [], tags: [] } as ResolvedPlan,
    });

    expect(decideMock).not.toHaveBeenCalled();
    expect(routed).toHaveLength(1);
    expect(routed[0]?.assignment).toEqual({ folderId: null, level: 2, confidence: 0 });
    expect(routed[0]?.tokens).toBeUndefined();
  });
});
