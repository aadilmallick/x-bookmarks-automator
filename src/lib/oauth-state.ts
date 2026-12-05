import { decryptSecret, encryptSecret } from "@/lib/crypto";

/**
 * The OAuth handshake has to carry four things across a full-page redirect:
 * the CSRF nonce, the PKCE verifier, which auth mode is in play, and (in BYO
 * mode) the user's client secret. They travel in a short-lived, AES-GCM
 * encrypted, HTTP-only cookie — never in the query string, never in the DB.
 */

export const OAUTH_STATE_COOKIE = "mv_x_oauth_state";
export const OAUTH_STATE_TTL_SECONDS = 600; // 10 minutes

export interface OAuthStatePayload {
  /** Random CSRF nonce echoed back by X. */
  state: string;
  /** PKCE code_verifier (43–128 chars). */
  codeVerifier: string;
  mode: "platform" | "byo";
  /** Non-secret client id used for the handshake. */
  clientId: string;
  /** Encrypted-at-rest BYO client secret, already re-encrypted for the cookie. */
  encryptedClientSecret?: string;
}

export function encodeStateCookie(payload: OAuthStatePayload, key?: string): string {
  return encryptSecret(JSON.stringify(payload), key);
}

export function decodeStateCookie(value: string | undefined, key?: string): OAuthStatePayload | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(decryptSecret(value, key));
    if (!isOAuthStatePayload(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isOAuthStatePayload(value: unknown): value is OAuthStatePayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.state === "string" &&
    candidate.state.length > 0 &&
    typeof candidate.codeVerifier === "string" &&
    candidate.codeVerifier.length > 0 &&
    (candidate.mode === "platform" || candidate.mode === "byo") &&
    typeof candidate.clientId === "string" &&
    (candidate.encryptedClientSecret === undefined ||
      typeof candidate.encryptedClientSecret === "string")
  );
}

/** Cookie options shared by the start route and the callback cleanup. */
export function stateCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/api/x",
    maxAge: OAUTH_STATE_TTL_SECONDS,
  };
}
