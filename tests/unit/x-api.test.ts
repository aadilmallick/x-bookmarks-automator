import { describe, expect, it, vi } from "vitest";
import {
  fetchBookmarksPage,
  fetchXMe,
  mapTweetToRow,
  XApiError,
  type XBookmarksPage,
} from "@/lib/x-api";

const page: XBookmarksPage = {
  data: [
    {
      id: "111",
      text: "A great thread on RAG https://t.co/abc",
      author_id: "42",
      created_at: "2026-11-01T10:00:00.000Z",
      entities: {
        urls: [
          { expanded_url: "https://github.com/acme/rag", display_url: "github.com/acme/rag" },
          { expanded_url: "https://github.com/acme/rag" },
        ],
      },
      attachments: { media_keys: ["3_1", "missing"] },
    },
  ],
  includes: {
    users: [
      {
        id: "42",
        name: "Ada Lovelace",
        username: "ada",
        profile_image_url: "https://pbs.twimg.com/profile_images/1/ada_normal.jpg",
      },
    ],
    media: [
      {
        media_key: "3_1",
        type: "photo",
        url: "https://pbs.twimg.com/media/abc.jpg",
        preview_image_url: "https://pbs.twimg.com/media/abc-preview.jpg",
        alt_text: "diagram",
      },
    ],
  },
  meta: { result_count: 1, next_token: "next-1" },
};

describe("mapTweetToRow", () => {
  it("maps author, text, media and links", () => {
    const row = mapTweetToRow(page.data![0]!, page, {
      userId: "user-1",
      connectionId: "conn-1",
      order: 3,
    });

    expect(row.user_id).toBe("user-1");
    expect(row.connection_id).toBe("conn-1");
    expect(row.x_tweet_id).toBe("111");
    expect(row.author_handle).toBe("ada");
    expect(row.author_name).toBe("Ada Lovelace");
    expect(row.bookmarked_order).toBe(3);
    expect(row.tweet_created_at).toBe("2026-11-01T10:00:00.000Z");
  });

  it("upgrades the avatar to a 400x400 variant", () => {
    const row = mapTweetToRow(page.data![0]!, page, {
      userId: "u",
      connectionId: "c",
      order: 0,
    });
    expect(row.author_avatar).toBe("https://pbs.twimg.com/profile_images/1/ada_400x400.jpg");
  });

  it("dedupes external urls and records the host", () => {
    const row = mapTweetToRow(page.data![0]!, page, { userId: "u", connectionId: "c", order: 0 });
    expect(row.external_urls).toHaveLength(1);
    expect(row.external_urls[0]).toMatchObject({
      url: "https://github.com/acme/rag",
      host: "github.com",
    });
  });

  it("maps known media and skips keys missing from includes", () => {
    const row = mapTweetToRow(page.data![0]!, page, { userId: "u", connectionId: "c", order: 0 });
    expect(row.media_items).toHaveLength(1);
    expect(row.media_items[0]).toMatchObject({
      type: "photo",
      mediaKey: "3_1",
      altText: "diagram",
      storagePath: null,
    });
  });

  it("falls back to 'unknown' when the author is not expanded", () => {
    const bare: XBookmarksPage = { data: [{ id: "9", text: "hi" }] };
    const row = mapTweetToRow(bare.data![0]!, bare, { userId: "u", connectionId: "c", order: 0 });
    expect(row.author_handle).toBe("unknown");
    expect(row.author_avatar).toBeNull();
    expect(row.tweet_created_at).toBeNull();
  });
});

describe("fetchBookmarksPage", () => {
  it("requests the documented fields, expansions and pagination token", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(page), { status: 200 }));

    const result = await fetchBookmarksPage({
      accessToken: "token",
      xUserId: "42",
      paginationToken: "cursor-9",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.meta?.next_token).toBe("next-1");

    const [rawUrl, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const url = new URL(rawUrl);
    expect(url.pathname).toBe("/2/users/42/bookmarks");
    expect(url.searchParams.get("max_results")).toBe("100");
    expect(url.searchParams.get("pagination_token")).toBe("cursor-9");
    expect(url.searchParams.get("expansions")).toBe("author_id,attachments.media_keys");
    expect(url.searchParams.get("tweet.fields")).toContain("entities");
    expect(url.searchParams.get("media.fields")).toContain("preview_image_url");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token");
  });

  it("clamps max_results to the API maximum", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));

    await fetchBookmarksPage({
      accessToken: "t",
      xUserId: "1",
      maxResults: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const [rawUrl] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(rawUrl).searchParams.get("max_results")).toBe("100");
  });

  it("classifies 401 as unauthorized", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 401 }));

    await expect(
      fetchBookmarksPage({
        accessToken: "t",
        xUserId: "1",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "unauthorized", status: 401 });
  });

  it("classifies 429 as rate_limited and exposes the reset window", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response("{}", {
          status: 429,
          headers: { "x-rate-limit-reset": "1790000000" },
        }),
    );

    const error = await fetchBookmarksPage({
      accessToken: "t",
      xUserId: "1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(XApiError);
    expect((error as XApiError).code).toBe("rate_limited");
    expect((error as XApiError).retryAfterSeconds).toBe(1790000000);
  });

  it("classifies 403 and 500", async () => {
    for (const [status, code] of [
      [403, "forbidden"],
      [500, "server"],
    ] as const) {
      const fetchImpl = vi.fn(async () => new Response("{}", { status }));
      const error = await fetchBookmarksPage({
        accessToken: "t",
        xUserId: "1",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }).catch((caught: unknown) => caught);
      expect((error as XApiError).code).toBe(code);
    }
  });
});

describe("fetchXMe", () => {
  it("returns the resolved profile", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ data: { id: "42", name: "Ada", username: "ada" } }), {
        status: 200,
      }),
    );

    await expect(
      fetchXMe({ accessToken: "t", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).resolves.toMatchObject({ id: "42", username: "ada" });
  });

  it("throws when X returns no user", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));

    await expect(
      fetchXMe({ accessToken: "t", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toThrow(/did not return a user/);
  });
});
