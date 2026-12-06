import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chatLimitMessage,
  chatTurnLimit,
  consumeChatTurn,
  CHAT_WINDOW_SECONDS,
  DEFAULT_CHAT_TURNS_PER_HOUR,
} from "@/lib/ai/chat/rate-limit";

type RpcResult = { data: unknown; error: { message: string } | null };

function fakeSupabase(result: RpcResult) {
  const rpc = vi.fn(async () => result);
  return { client: { rpc } as unknown as Parameters<typeof consumeChatTurn>[0], rpc };
}

afterEach(() => {
  delete process.env.AI_CHAT_HOURLY_LIMIT;
});

describe("chatTurnLimit", () => {
  it("defaults to the shipped allowance", () => {
    delete process.env.AI_CHAT_HOURLY_LIMIT;
    expect(chatTurnLimit()).toBe(DEFAULT_CHAT_TURNS_PER_HOUR);
  });

  it("honours a positive override", () => {
    process.env.AI_CHAT_HOURLY_LIMIT = "5";
    expect(chatTurnLimit()).toBe(5);
  });

  it("ignores nonsense overrides rather than disabling the guard", () => {
    for (const value of ["0", "-3", "many", ""]) {
      process.env.AI_CHAT_HOURLY_LIMIT = value;
      expect(chatTurnLimit()).toBe(DEFAULT_CHAT_TURNS_PER_HOUR);
    }
  });
});

describe("consumeChatTurn", () => {
  it("passes the window and limit to the atomic function and maps a granted turn", async () => {
    const { client, rpc } = fakeSupabase({
      data: [{ allowed: true, used: 4, limit_value: 40, retry_after_seconds: 0 }],
      error: null,
    });

    await expect(consumeChatTurn(client, "user-1")).resolves.toEqual({
      allowed: true,
      used: 4,
      limit: 40,
      retryAfterSeconds: 0,
    });
    expect(rpc).toHaveBeenCalledWith("consume_ai_chat_slot", {
      p_user_id: "user-1",
      p_limit: DEFAULT_CHAT_TURNS_PER_HOUR,
      p_window_seconds: CHAT_WINDOW_SECONDS,
    });
  });

  it("reports a blocked turn with its retry window", async () => {
    const { client } = fakeSupabase({
      data: [{ allowed: false, used: 40, limit_value: 40, retry_after_seconds: 912 }],
      error: null,
    });

    const result = await consumeChatTurn(client, "user-1");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(912);
    expect(result.limit).toBe(40);
  });

  it("accepts a single-row object as well as an array", async () => {
    const { client } = fakeSupabase({
      data: { allowed: true, used: 1, limit_value: 10, retry_after_seconds: 0 },
      error: null,
    });
    expect((await consumeChatTurn(client, "user-1")).allowed).toBe(true);
  });

  it("fails open when the function errors, and says so", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = fakeSupabase({ data: null, error: { message: "function does not exist" } });

    const result = await consumeChatTurn(client, "user-1");
    expect(result.allowed).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("fails open on an empty result", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client } = fakeSupabase({ data: [], error: null });

    const result = await consumeChatTurn(client, "user-1");
    expect(result.allowed).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("chatLimitMessage", () => {
  it("rounds the wait up to whole minutes and stays grammatical", () => {
    const base = { allowed: false, used: 40, limit: 40 };
    expect(chatLimitMessage({ ...base, retryAfterSeconds: 30 })).toContain("about 1 minute.");
    expect(chatLimitMessage({ ...base, retryAfterSeconds: 600 })).toContain("about 10 minutes.");
  });

  it("mentions the actual limit", () => {
    expect(
      chatLimitMessage({ allowed: false, used: 5, limit: 5, retryAfterSeconds: 60 }),
    ).toContain("all 5 chat turns");
  });
});
