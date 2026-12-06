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

export interface TokenUsage {
  input: number;
  output: number;
}

/**
 * Normalise a provider's usage report, or `undefined` when it said nothing.
 *
 * A missing report is not zero spend, and saying "0 tokens" would hide the
 * calls that did happen, so the field stays absent instead.
 */
export function tokensOf(
  usage: { inputTokens?: number | null; outputTokens?: number | null } | null | undefined,
): TokenUsage | undefined {
  if (!usage) return undefined;
  const clean = (value: number | null | undefined) =>
    typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : null;
  const input = clean(usage.inputTokens);
  const output = clean(usage.outputTokens);
  if (input === null && output === null) return undefined;
  return { input: input ?? 0, output: output ?? 0 };
}

export function sumTokens(usages: readonly (TokenUsage | undefined)[]): TokenUsage | undefined {
  let input = 0;
  let output = 0;
  let seen = false;
  for (const usage of usages) {
    if (!usage) continue;
    seen = true;
    input += usage.input;
    output += usage.output;
  }
  return seen ? { input, output } : undefined;
}

export interface PhaseTiming {
  /** Stable phase id: `plan`, `route`, `tag`, `materialise`. */
  phase: string;
  /** Wall-clock time the phase spent inside model and database calls. */
  ms: number;
  /** Model calls issued by the phase; 0 for pure database steps. */
  calls: number;
  /** Tokens the phase spent, when the provider reported them. */
  tokens?: TokenUsage;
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
  tokens?: TokenUsage,
): RunTelemetry {
  const safeMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;
  const safeCalls = Number.isFinite(calls) ? Math.max(0, Math.trunc(calls)) : 0;

  const index = telemetry.phases.findIndex((entry) => entry.phase === phase);
  const phases = [...telemetry.phases];

  if (index >= 0 && phases[index]) {
    const current = phases[index]!;
    const merged = sumTokens([current.tokens, tokens]);
    phases[index] = {
      phase,
      ms: current.ms + safeMs,
      calls: current.calls + safeCalls,
      ...(merged ? { tokens: merged } : {}),
    };
  } else {
    phases.push({ phase, ms: safeMs, calls: safeCalls, ...(tokens ? { tokens } : {}) });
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

export function totalTokens(telemetry: RunTelemetry): TokenUsage {
  return sumTokens(telemetry.phases.map((phase) => phase.tokens)) ?? { input: 0, output: 0 };
}

/** `12345` → `12.3k`; exact under a thousand so small runs stay readable. */
function formatTokens(count: number): string {
  if (count < 1000) return String(count);
  return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0)}k`;
}

/** Compact human line for the job card, e.g. "9 model calls · 12.3k tokens · 41s". */
export function describeTelemetry(telemetry: RunTelemetry): string {
  const calls = totalCalls(telemetry);
  const ms = totalMs(telemetry);
  const tokens = totalTokens(telemetry);
  const total = tokens.input + tokens.output;
  const parts: string[] = [];
  if (calls > 0) parts.push(`${calls} model call${calls === 1 ? "" : "s"}`);
  // Tokens are the spend that calls only count; show them when reported.
  if (total > 0) parts.push(`${formatTokens(total)} tokens`);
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
        typeof entry.calls === "number" &&
        (entry.tokens === undefined ||
          (typeof entry.tokens === "object" &&
            entry.tokens !== null &&
            typeof (entry.tokens as { input?: unknown }).input === "number" &&
            typeof (entry.tokens as { output?: unknown }).output === "number"))
      );
    })
  );
}
