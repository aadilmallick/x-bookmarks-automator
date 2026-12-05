import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, findCall, type FakeResult } from "../helpers/fake-supabase";
import type { XConnection } from "@/lib/types";

const state = vi.hoisted(() => ({
  profile: { subscription_status: "active", subscription_tier: "pro" } as {
    subscription_status: string;
    subscription_tier: string;
  },
  tokenCalls: 0,
  archiveCalls: 0,
}));

vi.mock("@/lib/auth", () => ({
  getProfile: async () => state.profile,
}));

vi.mock("@/lib/x-tokens", () => ({
  loadCredentials: async () => ({
    accessToken: "stored-token",
    refreshToken: "refresh",
    byoClientSecret: null,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  }),
  ensureFreshToken: async () => {
    state.tokenCalls += 1;
    return { accessToken: "fresh-token", refreshed: true };
  },
}));

vi.mock("@/lib/media", () => ({
  archiveMediaItems: async ({ items }: { items: unknown[] }) => {
    state.archiveCalls += 1;
    return items;
  },
}));

const { syncConnection } = await import("@/lib/sync");

const connection: XConnection = {
  id: "conn-1",
  user_id: "user-1",
  x_user_id: "42",
  x_username: "ada",
  display_name: "Ada",
  avatar_url: null,
  auth_mode: "platform",
  byo_client_id: null,
  last_synced_at: null,
  sync_cursor: null,
  sync_status: "idle",
  last_error: null,
  created_at: "2026-01-01T00:00:00.000Z",
};

function pageResponse(ids: string[], nextToken?: string) {
  return new Response(
    JSON.stringify({
      data: ids.map((id) => ({ id, text: `text ${id}`, author_id: "42" })),
      includes: { users: [{ id: "42", name: "Ada", username: "ada" }], media: [] },
      meta: { result_count: ids.length, ...(nextToken ? { next_token: nextToken } : {}) },
    }),
    { status: 200 },
  );
}

interface Options {
  storedCount?: number;
  existingIds?: string[];
  upsertError?: { message: string; code?: string };
}

function buildSupabase({ storedCount = 0, existingIds = [], upsertError }: Options = {}) {
  return createFakeSupabase((ctx): FakeResult => {
    if (ctx.table === "x_connections") {
      if (ctx.op === "select") return { data: connection, error: null };
      if (ctx.op === "update") return { data: null, error: null };
    }
    if (ctx.table === "bookmarks") {
      if (ctx.op === "select" && ctx.args[0] === "id") {
        return { data: null, error: null, count: storedCount };
      }
      if (ctx.op === "select") {
        return { data: existingIds.map((id) => ({ x_tweet_id: id })), error: null };
      }
      if (ctx.op === "upsert") {
        if (upsertError) return { data: null, error: upsertError };
        const rows = ctx.payload as unknown[];
        return { data: rows.map((_, index) => ({ id: `row-${index}` })), error: null };
      }
    }
    return { data: null, error: null };
  });
}

beforeEach(() => {
  state.profile = { subscription_status: "active", subscription_tier: "pro" };
  state.tokenCalls = 0;
  state.archiveCalls = 0;
});

describe("syncConnection", () => {
  it("inserts every bookmark from a single page", async () => {
    const supabase = buildSupabase();
    const fetchImpl = vi.fn(async () => pageResponse(["1", "2", "3"]));

    const result = await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toMatchObject({ inserted: 3, scanned: 3, pages: 1, stoppedReason: "complete" });

    const upsert = findCall(supabase.calls, "bookmarks", "upsert");
    const rows = upsert?.payload as Array<{ x_tweet_id: string; user_id: string }>;
    expect(rows.map((row) => row.x_tweet_id)).toEqual(["1", "2", "3"]);
    expect(rows[0]?.user_id).toBe("user-1");
  });

  it("stops incrementally when the page is already stored", async () => {
    const supabase = buildSupabase({ existingIds: ["1", "2"] });
    const fetchImpl = vi.fn(async () => pageResponse(["1", "2"], "next"));

    const result = await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.stoppedReason).toBe("incremental_stop");
    expect(result.inserted).toBe(0);
    expect(findCall(supabase.calls, "bookmarks", "upsert")).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("follows pagination tokens and records the final cursor", async () => {
    const supabase = buildSupabase();
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      return call === 1 ? pageResponse(["1"], "cursor-2") : pageResponse(["2"]);
    });

    const result = await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toMatchObject({ inserted: 2, pages: 2, stoppedReason: "complete" });
    expect(result.nextCursor).toBeNull();

    const updates = supabase.calls.filter(
      (call) => call.table === "x_connections" && call.op === "update",
    );
    // The first update marks the run as "syncing"; the last one records the cursor.
    expect(updates[0]?.payload).toMatchObject({ sync_status: "syncing" });
    expect(updates.at(-1)?.payload).toMatchObject({
      sync_status: "idle",
      last_synced_at: expect.any(String),
    });
  });

  it("honours the free-tier stored cap", async () => {
    state.profile = { subscription_status: "free", subscription_tier: "free" };
    const supabase = buildSupabase({ storedCount: 99 });
    const fetchImpl = vi.fn(async () => pageResponse(["1", "2", "3"]));

    const result = await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.scanned).toBe(1);
    expect(result.stoppedReason).toBe("cap_reached");
    const upsert = findCall(supabase.calls, "bookmarks", "upsert");
    expect(upsert?.payload as unknown[]).toHaveLength(1);
  });

  it("refuses to sync when the stored quota is exhausted", async () => {
    state.profile = { subscription_status: "free", subscription_tier: "free" };
    const supabase = buildSupabase({ storedCount: 100 });
    const fetchImpl = vi.fn(async () => pageResponse(["1"]));

    await expect(
      syncConnection({
        supabase: supabase as never,
        admin: supabase as never,
        userId: "user-1",
        connectionId: "conn-1",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "plan_limit" });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("retries once with a forced refresh after a 401", async () => {
    const supabase = buildSupabase();
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      if (call === 1) return new Response("{}", { status: 401 });
      return pageResponse(["7"]);
    });

    const result = await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.inserted).toBe(1);
    expect(state.tokenCalls).toBe(2);
  });

  it("archives media for Pro accounts", async () => {
    const supabase = buildSupabase();
    const withMedia = new Response(
      JSON.stringify({
        data: [
          {
            id: "5",
            text: "with an image",
            author_id: "42",
            attachments: { media_keys: ["3_1"] },
          },
        ],
        includes: {
          users: [{ id: "42", name: "Ada", username: "ada" }],
          media: [{ media_key: "3_1", type: "photo", url: "https://img.test/a.jpg" }],
        },
        meta: { result_count: 1 },
      }),
      { status: 200 },
    );

    await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: vi.fn(async () => withMedia) as unknown as typeof fetch,
    });

    expect(state.archiveCalls).toBe(1);
  });

  it("does not archive media for free accounts", async () => {
    state.profile = { subscription_status: "free", subscription_tier: "free" };
    const supabase = buildSupabase();
    const withMedia = new Response(
      JSON.stringify({
        data: [{ id: "5", text: "x", author_id: "42", attachments: { media_keys: ["3_1"] } }],
        includes: {
          users: [{ id: "42", name: "Ada", username: "ada" }],
          media: [{ media_key: "3_1", type: "photo", url: "https://img.test/a.jpg" }],
        },
        meta: { result_count: 1 },
      }),
      { status: 200 },
    );

    await syncConnection({
      supabase: supabase as never,
      admin: supabase as never,
      userId: "user-1",
      connectionId: "conn-1",
      fetchImpl: vi.fn(async () => withMedia) as unknown as typeof fetch,
    });

    expect(state.archiveCalls).toBe(0);
  });

  it("marks the connection as errored when X fails", async () => {
    const supabase = buildSupabase();
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 500 }));

    await expect(
      syncConnection({
        supabase: supabase as never,
        admin: supabase as never,
        userId: "user-1",
        connectionId: "conn-1",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toBeTruthy();

    const updates = supabase.calls.filter(
      (call) => call.table === "x_connections" && call.op === "update",
    );
    const errorUpdate = updates.at(-1);
    expect(errorUpdate?.payload).toMatchObject({ sync_status: "error" });
  });

  it("reports a missing connection as not_found", async () => {
    const supabase = createFakeSupabase(() => ({ data: null, error: null }));

    await expect(
      syncConnection({
        supabase: supabase as never,
        admin: supabase as never,
        userId: "user-1",
        connectionId: "missing",
        fetchImpl: vi.fn() as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
