import { describe, expect, it } from "vitest";
import {
  appendLogEntry,
  MAX_JOB_LOG,
  type AiJobLogEntry,
} from "@/lib/ai/jobs/types";

function entry(overrides: Partial<AiJobLogEntry> = {}): AiJobLogEntry {
  return {
    at: "2026-01-01T00:00:00.000Z",
    kind: "step",
    label: "Studying your vault",
    detail: "Reading your folders, tags and bookmarks",
    ...overrides,
  };
}

describe("appendLogEntry", () => {
  it("appends a new line at the end, timestamps untouched", () => {
    const next = appendLogEntry([], entry());

    expect(next).toEqual([entry()]);
  });

  it("keeps entries in the order the worker wrote them", () => {
    const first = entry({ label: "Run started", detail: "26 bookmarks queued" });
    const second = entry({ label: "Plan ready", detail: "Three themes" });

    const next = appendLogEntry(appendLogEntry([], first), second);

    expect(next.map((line) => line.label)).toEqual(["Run started", "Plan ready"]);
  });

  it("collapses a repeat of the previous line, returning the same array", () => {
    const log = [entry()];

    // Identity, not just equality: the store skips the write when nothing changed.
    expect(appendLogEntry(log, entry({ at: "2026-01-01T00:00:05.000Z" }))).toBe(log);
  });

  it("only collapses consecutive repeats", () => {
    const repeated = entry();
    const other = entry({ label: "Taxonomy ready", kind: "info", detail: "3 folders · 0 tags" });
    const log = appendLogEntry(appendLogEntry(appendLogEntry([], repeated), other), repeated);

    expect(log).toHaveLength(3);
  });

  it("treats a different kind, label or detail as a new line", () => {
    const log = [entry()];

    expect(appendLogEntry(log, entry({ kind: "info" }))).not.toBe(log);
    expect(appendLogEntry(log, entry({ label: "Other" }))).not.toBe(log);
    expect(appendLogEntry(log, entry({ detail: null }))).not.toBe(log);
  });

  it("drops the oldest entries so the row cannot grow without bound", () => {
    let log: readonly AiJobLogEntry[] = [];
    for (let index = 0; index < MAX_JOB_LOG + 5; index += 1) {
      log = appendLogEntry(log, entry({ label: `step ${index}`, detail: null }));
    }

    expect(log).toHaveLength(MAX_JOB_LOG);
    expect(log[0]?.label).toBe("step 5");
    expect(log.at(-1)?.label).toBe(`step ${MAX_JOB_LOG + 4}`);
  });

  it("never mutates the array it was given", () => {
    const log = [entry()];
    const snapshot = [...log];

    appendLogEntry(log, entry({ label: "Next" }));

    expect(log).toEqual(snapshot);
  });
});
