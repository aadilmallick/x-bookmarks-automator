/**
 * Per-run telemetry.
 *
 * A job's card has always shown elapsed time, but that number is dominated by
 * queueing and network, so it cannot answer "where did the money go". Each step
 * now measures its own phase (planning, routing, tagging) as it returns, the
 * workflow accumulates the results deterministically, and `finalizeStep` writes
 * one summary onto the job row. That row is the only place the numbers live —
 * no extra table, no metrics backend, and nothing that identifies a bookmark.
 */

export interface PhaseTiming {
  /** Stable phase id: `plan`, `route`, `tag`, `materialise`. */
  phase: string;
  /** Wall-clock time the phase spent inside model and database calls. */
  ms: number;
  /** Model calls issued by the phase; 0 for pure database steps. */
  calls: number;
}

export interface RunTelemetry {
  startedAt: string;
  finishedAt: string | null;
  phases: PhaseTiming[];
}

export function emptyTelemetry(startedAt: string): RunTelemetry {
  return { startedAt, finishedAt: null, phases: [] };
}

/**
 * Add one phase, merging with an existing phase of the same id.
 *
 * Merging matters because routing and tagging run once per batch: eight batches
 * produce eight `route` timings, and the summary should read one line, not
 * eight.
 */
export function addPhase(
  telemetry: RunTelemetry,
  phase: string,
  ms: number,
  calls = 0,
): RunTelemetry {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;
  const safeCalls = Number.isFinite(calls) ? Math.max(0, Math.trunc(calls)) : 0;

  const index = telemetry.phases.findIndex((entry) => entry.phase === phase);
  const phases = [...telemetry.phases];

  if (index >= 0 && phases[index]) {
    const current = phases[index]!;
    phases[index] = {
      phase,
      ms: current.ms + safeMs,
      calls: current.calls + safeCalls,
    };
  } else {
    phases.push({ phase, ms: safeMs, calls: safeCalls });
  }

  return { ...telemetry, phases };
}

export function finishTelemetry(telemetry: RunTelemetry, finishedAt: string): RunTelemetry {
  return { ...telemetry, finishedAt };
}

export function totalMs(telemetry: RunTelemetry): number {
  return telemetry.phases.reduce((sum, phase) => sum + phase.ms, 0);
}

export function totalCalls(telemetry: RunTelemetry): number {
  return telemetry.phases.reduce((sum, phase) => sum + phase.calls, 0);
}

/** Compact human line for the job card, e.g. "9 model calls · 41s". */
export function describeTelemetry(telemetry: RunTelemetry): string {
  const calls = totalCalls(telemetry);
  const ms = totalMs(telemetry);
  const parts: string[] = [];
  if (calls > 0) parts.push(`${calls} model call${calls === 1 ? "" : "s"}`);
  // A phase under a second is still worth showing: it says work happened.
  if (ms > 0) parts.push(ms < 1000 ? "<1s" : `${Math.round(ms / 1000)}s`);
  return parts.join(" · ");
}

/** Validate a stored blob before anything reads it as telemetry. */
export function isRunTelemetry(value: unknown): value is RunTelemetry {
  if (!value || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  return (
    typeof raw.startedAt === "string" &&
    Array.isArray(raw.phases) &&
    raw.phases.every((phase) => {
      if (!phase || typeof phase !== "object") return false;
      const entry = phase as Record<string, unknown>;
      return (
        typeof entry.phase === "string" &&
        typeof entry.ms === "number" &&
        typeof entry.calls === "number"
      );
    })
  );
}
