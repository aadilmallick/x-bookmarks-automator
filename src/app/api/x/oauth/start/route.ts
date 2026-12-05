import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthContext } from "@/lib/auth";
import { decryptSecret, encryptForVault } from "@/lib/crypto";
import { appUrl, optionalEnv, xPlatformClientId, xPlatformClientSecret } from "@/lib/env";
import {
  OAUTH_STATE_COOKIE,
  encodeStateCookie,
  stateCookieOptions,
  type OAuthStatePayload,
} from "@/lib/oauth-state";
import { buildAuthorizeUrl, generatePkcePair, generateState } from "@/lib/x-oauth";

export const dynamic = "force-dynamic";

/** Set by POST /api/x/connections/byo/init, consumed here and cleared. */
export const BYO_PENDING_COOKIE = "mv_byo_pending";

function isSecureOrigin(): boolean {
  return appUrl().startsWith("https://");
}

function fail(request: Request, message: string) {
  return NextResponse.redirect(
    new URL(`/dashboard?error=${encodeURIComponent(message)}`, new URL(request.url).origin),
  );
}

/**
 * Begin the X OAuth 2.0 PKCE handshake for either mode.
 *
 * PKCE state (nonce, verifier, mode, BYO secret) is sealed into an AES-GCM
 * encrypted, HttpOnly cookie rather than the query string: the query string is
 * visible to analytics, browser history, and any redirect chain.
 */
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.redirect(new URL("/login?next=/dashboard", new URL(request.url).origin));
  }

  const mode = new URL(request.url).searchParams.get("mode") === "byo" ? "byo" : "platform";
  const cookieStore = await cookies();

  let clientId: string;
  let encryptedClientSecret: string | undefined;

  if (mode === "byo") {
    const pending = cookieStore.get(BYO_PENDING_COOKIE)?.value;
    if (!pending) {
      return fail(request, "Your X app credentials expired. Please paste them again.");
    }

    try {
      const parsed = JSON.parse(decryptSecret(pending)) as {
        clientId?: unknown;
        clientSecret?: unknown;
      };
      if (typeof parsed.clientId !== "string" || typeof parsed.clientSecret !== "string") {
        return fail(request, "Your X app credentials were malformed. Please paste them again.");
      }
      clientId = parsed.clientId;
      encryptedClientSecret = encryptForVault(parsed.clientSecret);
    } catch {
      return fail(request, "Your X app credentials could not be read. Please paste them again.");
    }
  } else {
    if (!optionalEnv("X_PLATFORM_CLIENT_ID") || !optionalEnv("X_PLATFORM_CLIENT_SECRET")) {
      return fail(request, "X sign-in is not configured on this deployment yet.");
    }
    clientId = xPlatformClientId();
    // Only used at the callback; no need to carry it in the cookie.
    void xPlatformClientSecret();
  }

  const pkce = generatePkcePair();
  const payload: OAuthStatePayload = {
    state: generateState(),
    codeVerifier: pkce.codeVerifier,
    mode,
    clientId,
    ...(encryptedClientSecret ? { encryptedClientSecret } : {}),
  };

  const response = NextResponse.redirect(
    buildAuthorizeUrl({
      clientId,
      state: payload.state,
      codeChallenge: pkce.codeChallenge,
    }),
  );

  response.cookies.set(
    OAUTH_STATE_COOKIE,
    encodeStateCookie(payload),
    stateCookieOptions(isSecureOrigin()),
  );
  response.cookies.delete(BYO_PENDING_COOKIE);

  return response;
}
