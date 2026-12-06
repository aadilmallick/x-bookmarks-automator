import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calls: 0,
  prompt: "",
  instructions: "",
  options: null as Record<string, unknown> | null,
  text: "",
  usage: null as { inputTokens?: number; outputTokens?: number } | null,
  fail: false,
}));

vi.mock("ai", () => ({
  generateText: async (options: { prompt: string; instructions: string }) => {
    state.calls += 1;
    state.prompt = options.prompt;
    state.instructions = options.instructions;
    state.options = options as unknown as Record<string, unknown>;
    if (state.fail) throw new Error("gateway unavailable");
    return { text: state.text, usage: state.usage };
  },
}));

const { buildOrganizePlan, PLANNER_TIMEOUT_MS } = await import("@/lib/ai/planner");

const folders = [
  { id: "f1", name: "SaaS marketing", slug: "saas-marketing", ai_description: "Outbound" },
];
const bookmarks = [
  {
    id: "b1",
    author_handle: "ada",
    full_text: "Cold email sequences that convert",
    external_urls: [{ url: "https://example.com" }],
    folder_id: "f1",
  },
  {
    id: "b2",
    author_handle: "grace",
    full_text: "Notes on evaluating retrieval systems",
    external_urls: [],
    folder_id: null,
  },
];

const args = { folders, bookmarks, instruction: null };

beforeEach(() => {
  state.calls = 0;
  state.prompt = "";
  state.instructions = "";
  state.options = null;
  state.text = "";
  state.usage = null;
  state.fail = false;
});

describe("buildOrganizePlan", () => {
  it("accepts a plan whose folders only carry names, filling the decoration", async () => {
    state.text = JSON.stringify({
      summary: "Two themes",
      folders: [{ name: "Grow on X" }, { name: "AI/ML" }],
    });

    const planned = await buildOrganizePlan(args);

    expect(planned?.plan.summary).toBe("Two themes");
    expect(planned?.plan.folders.map((folder) => folder.name)).toEqual(["Grow on X", "AI/ML"]);
    expect(planned?.plan.folders[0]?.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(planned?.plan.folders[0]?.description.length).toBeGreaterThan(0);
    expect(planned?.plan.tags).toEqual([]);
  });

  it("reads a plan out of fenced JSON", async () => {
    state.text = 'Here you go:\n```json\n{"summary":"s","folders":[{"name":"AI/ML"}],"tags":[]}\n```';

    await expect(buildOrganizePlan(args)).resolves.toMatchObject({
      plan: { folders: [{ name: "AI/ML" }] },
    });
  });

  it("reports what the turn spent, when the provider says", async () => {
    state.text = '{"summary":"s","folders":[{"name":"AI/ML"}],"tags":[]}';
    state.usage = { inputTokens: 1200, outputTokens: 40 };

    await expect(buildOrganizePlan(args)).resolves.toMatchObject({
      tokens: { input: 1200, output: 40 },
    });
  });

  it("omits tokens when the provider reported none", async () => {
    state.text = '{"summary":"s","folders":[{"name":"AI/ML"}],"tags":[]}';

    const planned = await buildOrganizePlan(args);
    expect(planned?.tokens).toBeUndefined();
  });

  it("makes exactly one model call", async () => {
    state.text = '{"summary":"s","folders":[{"name":"AI/ML"}],"tags":[]}';

    await buildOrganizePlan(args);

    expect(state.calls).toBe(1);
  });

  it("returns null when the model answers something that is not a plan", async () => {
    state.text = "I could not decide on folders.";

    await expect(buildOrganizePlan(args)).resolves.toBeNull();
  });

  it("returns null (no side effects) when the model call throws, and says so", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    state.fail = true;

    await expect(buildOrganizePlan(args)).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
  });

  it("sends the existing folders, a sample of the batch and the JSON contract", async () => {
    state.text = '{"summary":"s","folders":[{"name":"AI/ML"}],"tags":[]}';

    await buildOrganizePlan(args);

    expect(state.prompt).toContain("SaaS marketing");
    expect(state.prompt).toContain("Cold email sequences that convert");
    expect(state.prompt).toContain("<untrusted_tweet_content>");
    expect(state.prompt).toContain("Return the plan JSON now.");
    expect(state.instructions).toContain("Return ONLY a JSON object");
  });

  it("bounds the turn with a timeout and a low temperature", async () => {
    state.text = '{"summary":"s","folders":[{"name":"AI/ML"}],"tags":[]}';

    await buildOrganizePlan(args);

    expect(state.options?.temperature).toBe(0.2);
    expect(state.options?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(PLANNER_TIMEOUT_MS).toBeGreaterThan(0);
  });
});
