import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  buildAuthorizeUrl,
  exchangeCodeForToken,
  generatePkcePair,
  generateState,
  isTokenExpired,
  refreshAccessToken,
  revokeXToken,
  tokenExpiryDate,
  XOAuthError,
  X_SCOPES,
  X_SCOPE_STRING,
} from "@/lib/x-oauth";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const TOKEN_PAYLOAD = {
  token_type: "bearer",
  expires_in: 7200,
  access_token: "access-123",
  refresh_token: "refresh-456",
  scope: "tweet.read users.read bookmark.read offline.access",
};

describe("generatePkcePair", () => {
  it("produces a 43-character verifier and its S256 challenge", () => {
    const { codeVerifier, codeChallenge, codeChallengeMethod } = generatePkcePair();

    expect(codeVerifier).toHaveLength(43);
    expect(codeChallengeMethod).toBe("S256");
    expect(codeChallenge).toBe(
      createHash("sha256").update(codeVerifier).digest("base64url"),
    );
  });

  it("uses a fresh verifier each time", () => {
    expect(generatePkcePair().codeVerifier).not.toBe(generatePkcePair().codeVerifier);
  });

  it("generates URL-safe state", () => {
    const state = generateState();
    expect(state).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(state.length).toBeGreaterThanOrEqual(30);
  });
});

describe("buildAuthorizeUrl", () => {
  it("includes every required parameter and scope", () => {
    const url = new URL(
      buildAuthorizeUrl({
        clientId: "client-1",
        state: "state-1",
        codeChallenge: "challenge-1",
        redirectUri: "http://localhost:3000/api/x/oauth/callback",
      }),
    );

    expect(url.origin + url.pathname).toBe("https://x.com/i/oauth2/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("state")).toBe("state-1");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-1");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe(X_SCOPE_STRING);
  });

  it("always requests offline.access so refresh tokens are issued", () => {
    expect(X_SCOPES).toContain("offline.access");
    expect(X_SCOPES).toContain("bookmark.read");
  });
});

describe("exchangeCodeForToken", () => {
  it("sends client_id in the body for a public client", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(TOKEN_PAYLOAD));

    const tokens = await exchangeCodeForToken({
      clientId: "public-client",
      code: "auth-code",
      codeVerifier: "verifier",
      redirectUri: "http://localhost:3000/api/x/oauth/callback",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(tokens.access_token).toBe("access-123");
    expect(tokens.refresh_token).toBe("refresh-456");
    expect(tokens.expires_in).toBe(7200);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.x.com/2/oauth2/token");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();

    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("client_id")).toBe("public-client");
    expect(body.get("code")).toBe("auth-code");
    expect(body.get("code_verifier")).toBe("verifier");
  });

  it("uses HTTP Basic and omits client_id for a confidential client", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(TOKEN_PAYLOAD));

    await exchangeCodeForToken({
      clientId: "confidential",
      clientSecret: "shhh",
      code: "auth-code",
      codeVerifier: "verifier",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from("confidential:shhh").toString("base64")}`,
    );
    expect(new URLSearchParams(init.body as string).get("client_id")).toBeNull();
  });

  it("throws XOAuthError on a non-2xx response", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "invalid_grant" }, 400));

    await expect(
      exchangeCodeForToken({
        clientId: "c",
        code: "bad",
        codeVerifier: "v",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(XOAuthError);
  });

  it("throws when the payload is missing a refresh token", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ access_token: "a", expires_in: 7200 }, 200),
    );

    await expect(
      exchangeCodeForToken({
        clientId: "c",
        code: "code",
        codeVerifier: "v",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/unexpected payload/);
  });
});

describe("refreshAccessToken", () => {
  it("posts grant_type=refresh_token", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ...TOKEN_PAYLOAD, refresh_token: "rotated" }));

    const tokens = await refreshAccessToken({
      clientId: "c",
      clientSecret: "s",
      refreshToken: "refresh-456",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(tokens.refresh_token).toBe("rotated");
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-456");
  });
});

describe("revokeXToken", () => {
  it("returns true on success", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 200 }));
    await expect(
      revokeXToken({ clientId: "c", token: "t", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).resolves.toBe(true);
  });

  it("returns false instead of throwing on network failure", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });
    await expect(
      revokeXToken({ clientId: "c", token: "t", fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).resolves.toBe(false);
  });
});

describe("token expiry helpers", () => {
  it("treats a token inside the 2-minute buffer as expired", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(isTokenExpired("2026-12-05T12:00:30Z", now)).toBe(true);
    expect(isTokenExpired("2026-12-05T12:05:00Z", now)).toBe(false);
  });

  it("treats an unparseable expiry as expired", () => {
    expect(isTokenExpired("not-a-date")).toBe(true);
  });

  it("computes an absolute expiry from expires_in", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(tokenExpiryDate(7200, now).toISOString()).toBe("2026-12-05T14:00:00.000Z");
  });
});
