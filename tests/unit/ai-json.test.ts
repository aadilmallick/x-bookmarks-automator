import { describe, expect, it } from "vitest";
import { extractJsonObject, JSON_OUTPUT_CONTRACT } from "@/lib/ai/json";

/**
 * `extractJsonObject` is the tolerant reader shared by the planner and the
 * tagger: both ask for bare JSON and both occasionally get a fenced block or a
 * sentence of prose around it.
 */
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

  it("parses a nested plan-shaped object", () => {
    const plan = {
      summary: "Two folders",
      folders: [{ name: "AI", description: "models", color: "#6366f1", rationale: null }],
    };
    expect(extractJsonObject(JSON.stringify(plan))).toEqual(plan);
  });

  it("returns null for empty or non-JSON text", () => {
    expect(extractJsonObject("")).toBeNull();
    expect(extractJsonObject("no json here")).toBeNull();
    expect(extractJsonObject("{broken json}")).toBeNull();
  });

  it("states the contract the prompts append", () => {
    expect(JSON_OUTPUT_CONTRACT).toContain("JSON");
  });
});
