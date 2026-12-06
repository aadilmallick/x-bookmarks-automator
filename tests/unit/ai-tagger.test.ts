import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  prompt: "",
  instructions: "",
  options: null as Record<string, unknown> | null,
  text: "",
  usage: null as { inputTokens?: number; outputTokens?: number } | null,
  fail: false,
}));

vi.mock("ai", () => ({
  generateText: async (options: { prompt: string; instructions: string }) => {
    state.prompt = options.prompt;
    state.instructions = options.instructions;
    state.options = options as unknown as Record<string, unknown>;
    if (state.fail) throw new Error("gateway unavailable");
    return { text: state.text, usage: state.usage };
  },
}));

const { normalizeTagBatch, tagBookmarkBatch, MAX_TAGS_PER_BOOKMARK, TAGGER_TIMEOUT_MS } =
  await import("@/lib/ai/tagger");

const bookmarks = [
  { id: "b1", author: "@ada", text: "Cold email sequences that convert", linkCount: 1, folder: null },
  { id: "b2", author: "@grace", text: "Evaluating retrieval systems", linkCount: 0, folder: "AI/ML" },
];

beforeEach(() => {
  state.prompt = "";
  state.instructions = "";
  state.options = null;
  state.text = "";
  state.usage = null;
  state.fail = false;
});

describe("normalizeTagBatch", () => {
  it("keeps assignments for bookmarks in the batch only", () => {
    const batch = normalizeTagBatch(
      {
        assignments: [
          { bookmarkId: "b1", tags: ["cold-email"] },
          { bookmarkId: "someone-elses-bookmark", tags: ["leak"] },
        ],
      },
      bookmarks,
    );

    expect(batch?.assignments).toEqual([{ bookmarkId: "b1", tagNames: ["Cold Email"] }]);
  });

  it("normalises tag spellings and dedupes them", () => {
    const batch = normalizeTagBatch(
      { assignments: [{ bookmarkId: "b1", tags: ["Cold Email", "cold email", "COLD-EMAIL"] }] },
      bookmarks,
    );

    expect(batch?.assignments[0]?.tagNames).toEqual(["Cold Email"]);
  });

  it(`caps a bookmark at ${MAX_TAGS_PER_BOOKMARK} tags`, () => {
    const batch = normalizeTagBatch(
      { assignments: [{ bookmarkId: "b1", tags: ["a", "b", "c", "d", "e"] }] },
      bookmarks,
    );

    expect(batch?.assignments[0]?.tagNames).toEqual(["A", "B", "C"]);
  });

  it("drops tag names that slug to nothing instead of creating junk tags", () => {
    const batch = normalizeTagBatch(
      { assignments: [{ bookmarkId: "b1", tags: ["!!!", "  ", "real-tag"] }] },
      bookmarks,
    );

    expect(batch?.assignments[0]?.tagNames).toEqual(["Real Tag"]);
  });

  it("always answers for a batch member, even when it got no tags", () => {
    const batch = normalizeTagBatch({ assignments: [{ bookmarkId: "b1", tags: [] }] }, bookmarks);

    expect(batch?.assignments).toEqual([{ bookmarkId: "b1", tagNames: [] }]);
  });

  it("returns null when nothing usable came back", () => {
    expect(normalizeTagBatch(null, bookmarks)).toBeNull();
    expect(normalizeTagBatch("nope", bookmarks)).toBeNull();
    expect(normalizeTagBatch({}, bookmarks)).toBeNull();
    expect(normalizeTagBatch({ assignments: [] }, bookmarks)).toBeNull();
    expect(normalizeTagBatch({ assignments: [{ bookmarkId: "unknown", tags: ["x"] }] }, bookmarks)).toBeNull();
  });
});

describe("tagBookmarkBatch", () => {
  it("returns the normalised batch for a well-formed answer", async () => {
    state.text = JSON.stringify({
      assignments: [
        { bookmarkId: "b1", tags: ["cold-email", "growth"] },
        { bookmarkId: "b2", tags: ["rag"] },
      ],
    });

    const tagged = await tagBookmarkBatch({ bookmarks, vocabulary: ["Growth"] });

    expect(tagged?.batch.assignments).toEqual([
      { bookmarkId: "b1", tagNames: ["Cold Email", "Growth"] },
      { bookmarkId: "b2", tagNames: ["Rag"] },
    ]);
  });

  it("reads assignments out of fenced JSON", async () => {
    state.text = 'Sure:\n```json\n{"assignments":[{"bookmarkId":"b1","tags":["growth"]}]}\n```';

    await expect(tagBookmarkBatch({ bookmarks, vocabulary: [] })).resolves.toMatchObject({
      batch: { assignments: [{ bookmarkId: "b1", tagNames: ["Growth"] }] },
    });
  });

  it("reports what the batch cost, when the provider says", async () => {
    state.text = '{"assignments":[{"bookmarkId":"b1","tags":["growth"]}]}';
    state.usage = { inputTokens: 900, outputTokens: 30 };

    await expect(tagBookmarkBatch({ bookmarks, vocabulary: [] })).resolves.toMatchObject({
      tokens: { input: 900, output: 30 },
    });
  });

  it("sends the current vocabulary, the batch ids and the untrusted delimiters", async () => {
    state.text = '{"assignments":[{"bookmarkId":"b1","tags":["growth"]}]}';

    await tagBookmarkBatch({
      bookmarks,
      vocabulary: ["Cold Email", "Growth"],
      instruction: "prefer topics over authors",
    });

    expect(state.prompt).toContain("Cold Email");
    expect(state.prompt).toContain("b1");
    expect(state.prompt).toContain("prefer topics over authors");
    expect(state.prompt).toContain("<untrusted_tweet_content>");
    expect(state.prompt).toContain("Return the assignments JSON now.");
    expect(state.instructions).toContain("Return ONLY a JSON object");
  });

  it("bounds the call with a timeout and a low temperature", async () => {
    state.text = '{"assignments":[{"bookmarkId":"b1","tags":["growth"]}]}';

    await tagBookmarkBatch({ bookmarks, vocabulary: [] });

    expect(state.options?.temperature).toBe(0.2);
    expect(state.options?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(TAGGER_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it("returns null when the answer is not a batch, without throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.text = "I could not tag these.";

    await expect(tagBookmarkBatch({ bookmarks, vocabulary: [] })).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it("returns null when the call fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    state.fail = true;

    await expect(tagBookmarkBatch({ bookmarks, vocabulary: [] })).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
  });
});
