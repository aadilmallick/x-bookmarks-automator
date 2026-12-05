import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/env";

/**
 * X (Twitter) OAuth 2.0 with PKCE.
 *
 * This module is deliberately free of database and Next.js imports so it can be
 * unit tested in isolation. Everything is dependency-injectable (`fetchImpl`).
 */

export const X_AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";
export const X_TOKEN_URL = "https://api.x.com/2/oauth2/token";
export const X_REVOKE_URL = "https://api.x.com/2/oauth2/revoke";
export const X_ME_URL = "https://api.x.com/2/users/me";
export const X_API_BASE = "https://api.x.com/2";

/**
 * `offline.access` is what makes X issue a refresh token. Without it the
 * connection silently dies one hour after consent.
 */
export const X_SCOPES = ["tweet.read", "users.read", "bookmark.read", "offline.access"] as const;
export const X_SCOPE_STRING = X_SCOPES.join(" ");

export type XAuthMode = "platform" | "byo";

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
}

/** RFC 7636 verifier (base64url, 43 chars) and its S256 challenge. */
export function generatePkcePair(): PkcePair {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge, codeChallengeMethod: "S256" };
}

/** Opaque CSRF nonce. */
export function generateState(): string {
  return randomBytes(24).toString("base64url");
}

/** The redirect URI registered on the X developer app. */
export function xCallbackUrl(): string {
  return `${appUrl()}/api/x/oauth/callback`;
}

export interface AuthorizeUrlArgs {
  clientId: string;
  state: string;
  codeChallenge: string;
  redirectUri?: string;
}

export function buildAuthorizeUrl({
  clientId,
  state,
  codeChallenge,
  redirectUri = xCallbackUrl(),
}: AuthorizeUrlArgs): string {
  const url = new URL(X_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", X_SCOPE_STRING);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export interface XTokenSet {
  access_token: string;
  refresh_token: string;
  /** Lifetime of the access token in seconds (X typically returns 7200). */
  expires_in: number;
  scope?: string;
  token_type?: string;
}

export class XOAuthError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: string,
  ) {
    super(message);
    this.name = "XOAuthError";
  }
}

export interface XTokenRequestArgs {
  clientId: string;
  /** Present for confidential clients (platform app and BYO apps). */
  clientSecret?: string;
  fetchImpl?: typeof fetch;
}

function clientAuthHeaders(args: { clientId: string; clientSecret?: string }): HeadersInit {
  if (args.clientSecret) {
    const basic = Buffer.from(`${args.clientId}:${args.clientSecret}`).toString("base64");
    return {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    };
  }
  return { "Content-Type": "application/x-www-form-urlencoded" };
}

async function postToken(
  body: URLSearchParams,
  args: XTokenRequestArgs,
): Promise<XTokenSet> {
  const doFetch = args.fetchImpl ?? fetch;

  // Public clients authenticate by including client_id in the body; confidential
  // clients must use HTTP Basic and must NOT also send client_id.
  if (!args.clientSecret) body.set("client_id", args.clientId);

  const response = await doFetch(X_TOKEN_URL, {
    method: "POST",
    headers: clientAuthHeaders(args),
    body: body.toString(),
    cache: "no-store",
  });

  const text = await response.text();
  if (!response.ok) {
    throw new XOAuthError(`X token endpoint returned ${response.status}`, response.status, text);
  }

  const parsed = safeJson(text);
  if (
    !parsed ||
    typeof parsed.access_token !== "string" ||
    typeof parsed.refresh_token !== "string" ||
    typeof parsed.expires_in !== "number"
  ) {
    throw new XOAuthError("X token endpoint returned an unexpected payload", response.status, text);
  }

  return parsed as unknown as XTokenSet;
}

export interface ExchangeCodeArgs extends XTokenRequestArgs {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}

/** Exchange the authorization code for the first token pair. */
export async function exchangeCodeForToken(args: ExchangeCodeArgs): Promise<XTokenSet> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: args.code,
    redirect_uri: args.redirectUri ?? xCallbackUrl(),
    code_verifier: args.codeVerifier,
  });
  return postToken(body, args);
}

/** Rotate an expiring token pair. X invalidates the old refresh token on use. */
export async function refreshAccessToken(
  args: XTokenRequestArgs & { refreshToken: string },
): Promise<XTokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: args.refreshToken,
  });
  return postToken(body, args);
}

/** Best-effort revocation; never throws. */
export async function revokeXToken(
  args: XTokenRequestArgs & { token: string; tokenTypeHint?: "access_token" | "refresh_token" },
): Promise<boolean> {
  const doFetch = args.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    token: args.token,
    token_type_hint: args.tokenTypeHint ?? "refresh_token",
  });
  if (!args.clientSecret) body.set("client_id", args.clientId);

  try {
    const response = await doFetch(X_REVOKE_URL, {
      method: "POST",
      headers: clientAuthHeaders(args),
      body: body.toString(),
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

function safeJson(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** When a fresh token pair should be considered expired (2 minute safety margin). */
export function tokenExpiryDate(expiresInSeconds: number, now = Date.now()): Date {
  return new Date(now + expiresInSeconds * 1000);
}

export function isTokenExpired(expiresAt: string | Date, now = Date.now()): boolean {
  const ts = typeof expiresAt === "string" ? Date.parse(expiresAt) : expiresAt.getTime();
  if (Number.isNaN(ts)) return true;
  return ts - now < 2 * 60 * 1000;
}
