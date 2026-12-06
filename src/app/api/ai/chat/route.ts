import { NextResponse } from "next/server";
import { chat, toServerSentEventsResponse, type UIMessage } from "@tanstack/ai";
import { vercelGatewayText, type VercelGatewayChatModel } from "@tanstack/ai-vercel-gateway";
import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, parseBody } from "@/lib/api";
import { aiModelId, isAgentChatEnabled } from "@/lib/env";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { aiChatRequestSchema } from "@/lib/validation";
import { AI_OPT_OUT_MESSAGE, isAiEnabled } from "@/lib/ai/access";
import { createChatTools } from "@/lib/ai/chat/tools";
import { chatLimitMessage, consumeChatTurn } from "@/lib/ai/chat/rate-limit";
import { CHAT_SYSTEM_PROMPT } from "@/lib/ai/prompt";

export const dynamic = "force-dynamic";
/** A tool-using turn can take several model round trips; give it room. */
export const maxDuration = 120;

/**
 * Agent chat endpoint (TanStack AI + Vercel AI Gateway).
 *
 * Streaming uses AG-UI events over SSE (`toServerSentEventsResponse`), which the
 * client's `fetchServerSentEvents` transport parses into message parts — text,
 * tool calls and tool results all arrive incrementally.
 *
 * Three deliberate choices:
 *   - The flag is checked here as well as in the UI, so a hidden feature cannot
 *     be reached by crafting a request.
 *   - Any signed-in user may chat (it is read-mostly and cheap), while the tool
 *     that starts a batch job inherits the Pro gate from the jobs endpoint.
 *   - Every turn is metered per user before the model is called, because a
 *     tool-using turn can be several paid round trips. See `rate-limit.ts`.
 */
export async function POST(request: Request) {
  if (!isAgentChatEnabled()) return jsonError("Agent chat is not enabled on this deployment.", 404);
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to chat with your vault.", 401);

  // The opt-out is enforced here, not just by hiding the drawer: no request, no
  // model call, whatever the client sends.
  const profile = await getProfile(auth.supabase, auth.user.id);
  if (!isAiEnabled(profile)) return jsonError(AI_OPT_OUT_MESSAGE, 403);

  const parsed = await parseBody(request, aiChatRequestSchema);
  if (!parsed.ok) return parsed.response;

  const { messages, threadId } = parsed.data;

  // Meter before spending: the counter is durable (Postgres) so a cold start or
  // a second server instance cannot hand the same account a fresh allowance.
  // The service-role client is required — the function is revoked from users.
  const quota = await consumeChatTurn(getAdminSupabase(), auth.user.id);
  if (!quota.allowed) {
    return NextResponse.json(
      { error: chatLimitMessage(quota) },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(quota.retryAfterSeconds),
          "X-RateLimit-Limit": String(quota.limit),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  }

  // Propagate a client disconnect (or the Stop button) into the model call so
  // an aborted turn stops spending tokens immediately.
  const abortController = new AbortController();
  if (request.signal.aborted) abortController.abort();
  else request.signal.addEventListener("abort", () => abortController.abort());

  try {
    // The gateway model list is typed, but the free model in use here is newer
    // than the snapshot shipped with the adapter, so the id is asserted.
    const adapter = vercelGatewayText(aiModelId() as unknown as VercelGatewayChatModel, {
      api: "chat",
    });

    const stream = chat({
      adapter,
      messages: messages as unknown as UIMessage[],
      threadId,
      systemPrompts: [CHAT_SYSTEM_PROMPT],
      tools: createChatTools({ supabase: auth.supabase, userId: auth.user.id }),
      abortController,
    });

    const response = toServerSentEventsResponse(stream, { abortController });
    // Useful in devtools and for a future client-side counter.
    response.headers.set("X-RateLimit-Limit", String(quota.limit));
    response.headers.set("X-RateLimit-Remaining", String(Math.max(0, quota.limit - quota.used)));
    return response;
  } catch (error) {
    console.error("[ai/chat] failed", error instanceof Error ? error.message : error);
    return jsonError("The assistant is unavailable right now. Please try again.", 502);
  }
}
