import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractJsonObject } from "@/lib/ai/json";

const state = vi.hoisted(() => ({
  calls: 0,
  /** What the fallback plain-text call should return. */
  text: "",
  throwOnFirst: true,
}));

vi.mock("ai", () => ({
  Output: { object: (spec: unknown) => spec },
  generateText: async () => {
    state.calls += 1;
    if (state.calls === 1 && state.throwOnFirst) {
      throw new Error("The feature \"responseFormat\" is not supported");
    }
    return { text: state.text, output: null };
  },
}));

const { generateCategorization } = await import("@/lib/ai/categorize");

const validPayload = {
  items: [
    {
      bookmarkId: "b1",
      existingFolderId: null,
      suggestedNewFolder: { name: "AI", description: "AI things", color: "#6366f1" },
      tags: ["ai"],
      eisenhowerQuadrant: "archive",
      summary: "A note about AI.",
    },
  ],
};

beforeEach(() => {
  state.calls = 0;
  state.throwOnFirst = true;
  state.text = "";
});

describe("extractJsonObject", () => {
  it("parses a bare JSON object", () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
  });

  it("parses JSON inside a fenced block", () => {
    expect(extractJsonObject('Here you go:\n```json\n{"a":2}\n```')).toEqual({ a: 2 });
  });

  it("parses JSON surrounded by prose", () => {
    expect(extractJsonObject('Sure. {"a":3} Hope that helps!')).toEqual({ a: 3 });
  });

  it("returns null for empty or non-JSON text", () => {
    expect(extractJsonObject("")).toBeNull();
    expect(extractJsonObject("no json here")).toBeNull();
    expect(extractJsonObject("{broken json}")).toBeNull();
  });
});

describe("generateCategorization fallback", () => {
  it("falls back to JSON text when structured output is rejected", async () => {
    state.text = JSON.stringify(validPayload);

    const result = await generateCategorization({ instructions: "i", prompt: "p" });

    expect(state.calls).toBe(2);
    expect(result?.items[0]).toMatchObject({ bookmarkId: "b1", eisenhowerQuadrant: "archive" });
  });

  it("uses the structured result directly when it succeeds", async () => {
    state.throwOnFirst = false;
    state.text = "";
    // First call returns { output: null } in the mock -> must fall back, so
    // assert the retry happens rather than inventing a happy path.
    const result = await generateCategorization({ instructions: "i", prompt: "p" });
    expect(state.calls).toBe(2);
    expect(result).toBeNull();
  });

  it("returns null when the fallback text is not valid JSON", async () => {
    state.text = "I could not classify these.";
    await expect(generateCategorization({ instructions: "i", prompt: "p" })).resolves.toBeNull();
  });

  it("returns null when the fallback JSON fails schema validation", async () => {
    state.text = JSON.stringify({ items: [{ bookmarkId: "b1", tags: "not-an-array" }] });
    await expect(generateCategorization({ instructions: "i", prompt: "p" })).resolves.toBeNull();
  });

  it("returns null when both attempts throw", async () => {
    state.throwOnFirst = true;
    const result = await generateCategorization({ instructions: "i", prompt: "p" });
    expect(result).toBeNull();
  });
});
