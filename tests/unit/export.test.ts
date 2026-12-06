import { describe, expect, it } from "vitest";
import { bookmarksToCsv, bookmarksToJson, bookmarksToObsidianMarkdown } from "@/lib/ai/brief";
import type { Bookmark } from "@/lib/types";

function bookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: "b1",
    user_id: "u1",
    connection_id: "c1",
    x_tweet_id: "1234567890",
    author_handle: "ada",
    author_name: "Ada",
    author_avatar: null,
    full_text: "A post about RAG",
    external_urls: [{ url: "https://github.com/acme/rag", host: "github.com" }],
    media_items: [],
    tweet_created_at: null,
    bookmarked_order: 0,
    folder_id: "f1",
    eisenhower_quadrant: "archive",
    ai_level: null,
    ai_order: null,
    ai_summary: "Retrieval augmented generation explained.",
    ai_confidence: null,
    is_read: false,
    is_archived: false,
    created_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("bookmarksToObsidianMarkdown", () => {
  it("emits YAML frontmatter and groups by folder name", () => {
    const md = bookmarksToObsidianMarkdown({
      bookmarks: [bookmark(), bookmark({ id: "b2", folder_id: null, author_handle: "bob" })],
      folders: [{ id: "f1", name: "Research" }],
      exportedAt: new Date("2026-12-05T12:00:00.000Z"),
    });

    expect(md.startsWith("---")).toBe(true);
    expect(md).toContain("bookmark_count: 2");
    expect(md).toContain("exported_at: 2026-12-05T12:00:00.000Z");
    expect(md).toContain("## Research");
    expect(md).toContain("## Unfiled");
    expect(md).toContain("https://x.com/ada/status/1234567890");
  });

  it("includes the AI summary as a quote and the outbound link", () => {
    const md = bookmarksToObsidianMarkdown({
      bookmarks: [bookmark()],
      folders: [{ id: "f1", name: "Research" }],
    });
    expect(md).toContain("> Retrieval augmented generation explained.");
    expect(md).toContain("[https://github.com/acme/rag](https://github.com/acme/rag)");
  });

  it("handles bookmarks with no text", () => {
    const md = bookmarksToObsidianMarkdown({
      bookmarks: [bookmark({ full_text: "" })],
      folders: [],
    });
    expect(md).toContain("_(no text)_");
  });
});

describe("bookmarksToCsv", () => {
  it("quotes fields and escapes embedded quotes", () => {
    const csv = bookmarksToCsv([bookmark({ full_text: 'He said "hi", then left' })]);
    const [header, row] = csv.split("\r\n");
    expect(header).toContain("x_tweet_id");
    expect(row).toContain('"He said ""hi"", then left"');
  });

  it("writes one row per bookmark plus a header", () => {
    const csv = bookmarksToCsv([bookmark(), bookmark({ id: "b2" })]);
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("renders nulls as empty quoted strings", () => {
    const csv = bookmarksToCsv([bookmark({ folder_id: null, ai_summary: null })]);
    const row = csv.split("\r\n")[1] as string;
    // folder_id and ai_summary are null -> "" placeholders around the quadrant.
    expect(row).toContain('"","archive",""');
  });
});

describe("bookmarksToJson", () => {
  it("writes a stable, versioned envelope", () => {
    const parsed = JSON.parse(
      bookmarksToJson([bookmark()], new Date("2026-12-05T12:00:00.000Z")),
    ) as {
      app: string;
      version: number;
      count: number;
      exported_at: string;
      bookmarks: Array<{ url: string; tweet_id: string }>;
    };

    expect(parsed.app).toBe("MarkVault");
    expect(parsed.version).toBe(1);
    expect(parsed.count).toBe(1);
    expect(parsed.exported_at).toBe("2026-12-05T12:00:00.000Z");
    expect(parsed.bookmarks[0]?.url).toBe("https://x.com/ada/status/1234567890");
  });

  it("does not leak internal user or connection ids", () => {
    const json = bookmarksToJson([bookmark()]);
    expect(json).not.toContain("user_id");
    expect(json).not.toContain("connection_id");
  });
});
