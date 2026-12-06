import type { SupabaseClient } from "@supabase/supabase-js";
import { optionalEnv } from "@/lib/env";

/**
 * Per-user chat quota.
 *
 * Chat is the one AI surface any signed-in user can reach, and a tool-using turn
 * can be several model round trips, so it needs a limiter that a cold start
 * cannot reset and that every server instance shares. The counter lives in
 * Postgres (`ai_chat_usage`) and is consumed by one atomic function, so two
 * tabs cannot both slip under the limit.
 *
 * The window is a rolling hour rather than a fixed bucket: a user who burns the
 * whole allowance at 10:59 is not handed a fresh 40 turns at 11:00.
 */

/** Turns allowed per user per window. Tunable per deployment. */
export const DEFAULT_CHAT_TURNS_PER_HOUR = 40;
export const CHAT_WINDOW_SECONDS = 60 * 60;

export function chatTurnLimit(): number {
  const parsed = Number.parseInt(optionalEnv("AI_CHAT_HOURLY_LIMIT") ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CHAT_TURNS_PER_HOUR;
}

export interface ChatRateLimitResult {
  allowed: boolean;
  /** Slots in use after this attempt. */
  used: number;
  limit: number;
  /** Seconds until the oldest slot in the window ages out; 0 when allowed. */
  retryAfterSeconds: number;
}

interface SlotRow {
  allowed: boolean;
  used: number;
  limit_value: number;
  retry_after_seconds: number;
}

/**
 * Take one slot from the caller's window.
 *
 * Call this with a **service-role** client: `consume_ai_chat_slot` is revoked
 * from `anon` and `authenticated` so a browser cannot reset its own quota.
 *
 * Fails open. A database hiccup should not take chat offline for everyone, but
 * it is logged as a warning because it does mean the budget is unguarded for
 * the duration of the incident.
 */
export async function consumeChatTurn(
  supabase: SupabaseClient,
  userId: string,
): Promise<ChatRateLimitResult> {
  const limit = chatTurnLimit();
  const allow = (message: string): ChatRateLimitResult => {
    console.warn(`[ai/chat] ${message}, allowing turn`);
    return { allowed: true, used: 0, limit, retryAfterSeconds: 0 };
  };

  const { data, error } = await supabase.rpc("consume_ai_chat_slot", {
    p_user_id: userId,
    p_limit: limit,
    p_window_seconds: CHAT_WINDOW_SECONDS,
  });

  if (error) return allow(`rate limiter unavailable (${error.message})`);

  const row = (Array.isArray(data) ? data[0] : data) as SlotRow | null | undefined;
  if (!row) return allow("rate limiter returned no row");

  return {
    allowed: row.allowed,
    used: row.used,
    limit: row.limit_value,
    retryAfterSeconds: row.retry_after_seconds,
  };
}

/** Human-readable 429 body, in the voice of the rest of the product. */
export function chatLimitMessage(result: ChatRateLimitResult): string {
  const minutes = Math.max(1, Math.ceil(result.retryAfterSeconds / 60));
  return `You've used all ${result.limit} chat turns for this hour. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}
