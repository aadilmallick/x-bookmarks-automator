import { describe, expect, it } from "vitest";
import {
  addPhase,
  describeTelemetry,
  emptyTelemetry,
  isRunTelemetry,
  sumTokens,
  tokensOf,
  totalTokens,
} from "@/lib/ai/telemetry";

const startedAt = "2026-01-01T00:00:00.000Z";

describe("tokensOf", () => {
  it("keeps both counts when the provider reports them", () => {
    expect(tokensOf({ inputTokens: 1200, outputTokens: 40 })).toEqual({
      input: 1200,
      output: 40,
    });
  });

  it("treats a missing side as zero rather than as unknown", () => {
    expect(tokensOf({ inputTokens: 800 })).toEqual({ input: 800, output: 0 });
  });

  it("says nothing when the provider said nothing", () => {
    expect(tokensOf(null)).toBeUndefined();
    expect(tokensOf(undefined)).toBeUndefined();
    expect(tokensOf({})).toBeUndefined();
    expect(tokensOf({ inputTokens: Number.NaN })).toBeUndefined();
  });
});

describe("sumTokens", () => {
  it("adds what it was given and stays absent when it got nothing", () => {
    expect(
      sumTokens([{ input: 10, output: 1 }, undefined, { input: 5, output: 2 }]),
    ).toEqual({ input: 15, output: 3 });
    expect(sumTokens([undefined, undefined])).toBeUndefined();
  });
});

describe("telemetry tokens", () => {
  it("merges tokens across the batches of one phase", () => {
    let telemetry = emptyTelemetry(startedAt);
    telemetry = addPhase(telemetry, "route", 200, 24, { input: 500, output: 20 });
    telemetry = addPhase(telemetry, "route", 200, 24, { input: 500, output: 20 });

    expect(telemetry.phases).toHaveLength(1);
    expect(totalTokens(telemetry)).toEqual({ input: 1000, output: 40 });
  });

  it("keeps mixed phases honest: one with tokens, one without", () => {
    const telemetry = addPhase(
      addPhase(emptyTelemetry(startedAt), "plan", 4000, 1, { input: 900, output: 60 }),
      "materialise",
      120,
      0,
    );

    expect(totalTokens(telemetry)).toEqual({ input: 900, output: 60 });
    expect(describeTelemetry(telemetry)).toBe("1 model call · 960 tokens · 4s");
  });

  it("shows a rounded token line for big runs", () => {
    const telemetry = addPhase(emptyTelemetry(startedAt), "route", 20_000, 300, {
      input: 148_000,
      output: 3_900,
    });

    expect(describeTelemetry(telemetry)).toContain("152k tokens");
  });

  it("leaves the line as before when no usage was reported", () => {
    expect(describeTelemetry(addPhase(emptyTelemetry(startedAt), "tag", 41_000, 9))).toBe(
      "9 model calls · 41s",
    );
  });

  it("accepts a stored blob with tokens and rejects a malformed one", () => {
    const good = addPhase(emptyTelemetry(startedAt), "plan", 1000, 1, {
      input: 10,
      output: 2,
    });
    expect(isRunTelemetry(good)).toBe(true);

    expect(
      isRunTelemetry({
        startedAt,
        finishedAt: null,
        phases: [{ phase: "plan", ms: 1, calls: 1, tokens: { input: "many" } }],
      }),
    ).toBe(false);
  });
});
