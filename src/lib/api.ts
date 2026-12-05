import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import type { ZodType } from "zod";

/** Consistent JSON error envelope for every API route. */
export function jsonError(message: string, status: number, details?: unknown): NextResponse {
  return NextResponse.json(
    details === undefined ? { error: message } : { error: message, details },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Parse and validate a JSON body.
 * Returns a discriminated result so callers never use exceptions for control flow.
 */
export async function parseBody<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: jsonError("Request body must be valid JSON.", 400) };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError("Invalid request body.", 422, parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }))),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * CSRF defence for cookie-authenticated mutations.
 *
 * SameSite=Lax cookies already block cross-site POSTs in modern browsers; this
 * is the second layer, rejecting requests whose Origin is not our own app.
 * Requests without an Origin header (curl, server-to-server, Stripe webhooks)
 * are allowed and are separately protected by signature verification.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowed = new Set<string>();
  try {
    allowed.add(new URL(appUrl()).origin);
  } catch {
    /* ignore malformed configured URL */
  }
  const host = request.headers.get("host");
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }

  return allowed.has(origin);
}

export function forbiddenCrossOrigin(): NextResponse {
  return jsonError("Cross-origin request rejected.", 403);
}
