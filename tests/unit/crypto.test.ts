import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  EncryptionError,
  parseEncryptionKey,
  safeEqual,
} from "@/lib/crypto";

const KEY = "a".repeat(64);
const OTHER_KEY = "b".repeat(64);

describe("parseEncryptionKey", () => {
  it("accepts 64 hex characters", () => {
    expect(parseEncryptionKey(KEY)).toHaveLength(32);
  });

  it("rejects a missing key with an actionable message", () => {
    expect(() => parseEncryptionKey(undefined)).toThrow(/TOKEN_ENCRYPTION_KEY is not set/);
  });

  it("rejects non-hex characters", () => {
    expect(() => parseEncryptionKey("z".repeat(64))).toThrow(/hex string/);
  });

  it("rejects the wrong length", () => {
    expect(() => parseEncryptionKey("abc")).toThrow(/must be 64 hex characters/);
  });
});

describe("encryptSecret / decryptSecret", () => {
  it("round-trips ASCII, unicode and JSON payloads", () => {
    const values = [
      "simple-token",
      "tøken-with-ünicode-✓",
      JSON.stringify({ access_token: "a", refresh_token: "r", n: 1 }),
    ];
    for (const value of values) {
      expect(decryptSecret(encryptSecret(value, KEY), KEY)).toBe(value);
    }
  });

  it("emits the documented versioned format", () => {
    const payload = encryptSecret("hello", KEY);
    const parts = payload.split(".");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("v1");
    // 12-byte IV and 16-byte tag, base64url encoded.
    expect(Buffer.from(parts[1] as string, "base64url")).toHaveLength(12);
    expect(Buffer.from(parts[2] as string, "base64url")).toHaveLength(16);
  });

  it("uses a fresh IV for every encryption", () => {
    const a = encryptSecret("same", KEY);
    const b = encryptSecret("same", KEY);
    expect(a).not.toBe(b);
    expect(decryptSecret(a, KEY)).toBe(decryptSecret(b, KEY));
  });

  it("detects tampering with the ciphertext", () => {
    const payload = encryptSecret("secret-value", KEY);
    const parts = payload.split(".");
    const cipher = Buffer.from(parts[3] as string, "base64url");
    cipher[0] = (cipher[0] ?? 0) ^ 0xff;
    parts[3] = cipher.toString("base64url");

    expect(() => decryptSecret(parts.join("."), KEY)).toThrow(EncryptionError);
  });

  it("detects tampering with the auth tag", () => {
    const payload = encryptSecret("secret-value", KEY);
    const parts = payload.split(".");
    const tag = Buffer.from(parts[2] as string, "base64url");
    tag[0] = (tag[0] ?? 0) ^ 0xff;
    parts[2] = tag.toString("base64url");

    expect(() => decryptSecret(parts.join("."), KEY)).toThrow(/wrong key or tampered/);
  });

  it("fails with the wrong key", () => {
    const payload = encryptSecret("secret-value", KEY);
    expect(() => decryptSecret(payload, OTHER_KEY)).toThrow(/wrong key or tampered/);
  });

  it("rejects malformed payloads", () => {
    expect(() => decryptSecret("not-a-payload", KEY)).toThrow(/Malformed ciphertext/);
    expect(() => decryptSecret("v2.a.b.c", KEY)).toThrow(/Unsupported ciphertext version/);
  });

  it("refuses to encrypt empty values", () => {
    expect(() => encryptSecret("", KEY)).toThrow(/empty value/);
  });

  it("refuses a 16-byte key", () => {
    expect(() => encryptSecret("x", "a".repeat(32))).toThrow(/32 bytes/);
  });
});

describe("safeEqual", () => {
  it("compares equal strings", () => {
    expect(safeEqual("state-value", "state-value")).toBe(true);
  });

  it("rejects different strings and different lengths", () => {
    expect(safeEqual("state-value", "state-valuf")).toBe(false);
    expect(safeEqual("short", "much-longer-value")).toBe(false);
  });
});
