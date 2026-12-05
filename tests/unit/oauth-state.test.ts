import { describe, expect, it } from "vitest";
import {
  decodeStateCookie,
  encodeStateCookie,
  OAUTH_STATE_TTL_SECONDS,
  stateCookieOptions,
  type OAuthStatePayload,
} from "@/lib/oauth-state";
import { encryptSecret } from "@/lib/crypto";

const KEY = "c".repeat(64);

const payload: OAuthStatePayload = {
  state: "nonce-123",
  codeVerifier: "verifier-abc",
  mode: "platform",
  clientId: "client-1",
};

describe("OAuth state cookie", () => {
  it("round-trips a platform payload", () => {
    const decoded = decodeStateCookie(encodeStateCookie(payload, KEY), KEY);
    expect(decoded).toEqual(payload);
  });

  it("round-trips a BYO payload with an encrypted client secret", () => {
    const byo: OAuthStatePayload = {
      ...payload,
      mode: "byo",
      encryptedClientSecret: "v1.iv.tag.cipher",
    };
    expect(decodeStateCookie(encodeStateCookie(byo, KEY), KEY)).toEqual(byo);
  });

  it("returns null for a missing or tampered cookie", () => {
    expect(decodeStateCookie(undefined, KEY)).toBeNull();
    expect(decodeStateCookie("garbage", KEY)).toBeNull();

    const sealed = encodeStateCookie(payload, KEY);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(decodeStateCookie(parts.join("."), KEY)).toBeNull();
  });

  it("returns null for a payload with the wrong shape", () => {
    const wrong = encryptSecret(JSON.stringify({ state: "s" }), KEY);
    expect(decodeStateCookie(wrong, KEY)).toBeNull();
  });

  it("returns null when decrypted with another key", () => {
    const sealed = encodeStateCookie(payload, KEY);
    expect(decodeStateCookie(sealed, "d".repeat(64))).toBeNull();
  });

  it("uses hardened cookie options scoped to the API path", () => {
    const options = stateCookieOptions(true);
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.secure).toBe(true);
    expect(options.path).toBe("/api/x");
    expect(options.maxAge).toBe(OAUTH_STATE_TTL_SECONDS);
    expect(OAUTH_STATE_TTL_SECONDS).toBeLessThanOrEqual(600);
  });
});
