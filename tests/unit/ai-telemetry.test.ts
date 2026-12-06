import { describe, expect, it } from "vitest";
import {
  addPhase,
  describeTelemetry,
  emptyTelemetry,
  finishTelemetry,
  isRunTelemetry,
  totalCalls,
  totalMs,
} from "@/lib/ai/telemetry";

describe("run telemetry", () => {
  const startedAt = "2026-01-01T00:00:00.000Z";

  it("starts empty", () => {
    const telemetry = emptyTelemetry(startedAt);
    expect(telemetry).toEqual({ startedAt, finishedAt: null, phases: [] });
    expect(totalMs(telemetry)).toBe(0);
    expect(totalCalls(telemetry)).toBe(0);
  });

  it("adds distinct phases in order", () => {
    const telemetry = addPhase(addPhase(emptyTelemetry(startedAt), "plan", 1200, 1), "tag", 800, 1);
    expect(telemetry.phases.map((phase) => phase.phase)).toEqual(["plan", "tag"]);
    expect(totalMs(telemetry)).toBe(2000);
    expect(totalCalls(telemetry)).toBe(2);
  });

  it("merges repeated phases, because every batch reports one", () => {
    let telemetry = emptyTelemetry(startedAt);
    for (let index = 0; index < 3; index += 1) {
      telemetry = addPhase(telemetry, "route", 250, 24);
    }
    expect(telemetry.phases).toHaveLength(1);
    expect(telemetry.phases[0]).toEqual({ phase: "route", ms: 750, calls: 72 });
  });

  it("sanitises nonsense timings instead of throwing", () => {
    const telemetry = addPhase(emptyTelemetry(startedAt), "plan", Number.NaN, -3);
    expect(telemetry.phases[0]).toEqual({ phase: "plan", ms: 0, calls: 0 });
  });

  it("stamps the finish time without dropping phases", () => {
    const telemetry = finishTelemetry(
      addPhase(emptyTelemetry(startedAt), "plan", 1000, 1),
      "2026-01-01T00:00:09.000Z",
    );
    expect(telemetry.finishedAt).toBe("2026-01-01T00:00:09.000Z");
    expect(telemetry.phases).toHaveLength(1);
  });

  it("describes model calls and seconds for the card", () => {
    const telemetry = addPhase(emptyTelemetry(startedAt), "tag", 41_000, 9);
    expect(describeTelemetry(telemetry)).toBe("9 model calls · 41s");
  });

  it("omits the call part when no model was used, and shows sub-second work", () => {
    const telemetry = addPhase(emptyTelemetry(startedAt), "materialise", 300, 0);
    expect(describeTelemetry(telemetry)).toBe("<1s");
  });

  it("validates a stored blob before trusting it", () => {
    expect(isRunTelemetry(emptyTelemetry(startedAt))).toBe(true);
    expect(isRunTelemetry(null)).toBe(false);
    expect(isRunTelemetry({ startedAt: 1, phases: [] })).toBe(false);
    expect(isRunTelemetry({ startedAt, phases: [{ phase: "x", ms: "1" }] })).toBe(false);
  });
});
