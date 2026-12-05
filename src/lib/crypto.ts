import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Authenticated encryption for X OAuth tokens and BYO client secrets.
 *
 * Why not pgsodium? Supabase has marked pgsodium as pending deprecation, so
 * secrets are encrypted in the application layer with AES-256-GCM before they
 * ever reach Postgres. The database only ever stores ciphertext.
 *
 * Wire format (all base64url, dot separated):
 *
 *     v1.<iv>.<authTag>.<ciphertext>
 *
 * The version prefix allows a future key/algorithm rotation without ambiguity.
 */

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12; // 96-bit nonce, the GCM recommended size
const TAG_BYTES = 16;
const KEY_HEX_LENGTH = 64; // 32 bytes

export class EncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EncryptionError";
  }
}

/**
 * Parse a 64-character hex string into a 32-byte key.
 * Throws with actionable guidance on malformed input.
 */
export function parseEncryptionKey(hex: string | undefined): Buffer {
  if (!hex) {
    throw new EncryptionError(
      "TOKEN_ENCRYPTION_KEY is not set. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    );
  }
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    throw new EncryptionError("TOKEN_ENCRYPTION_KEY must be a hex string (0-9, a-f).");
  }
  if (hex.length !== KEY_HEX_LENGTH) {
    throw new EncryptionError(
      `TOKEN_ENCRYPTION_KEY must be ${KEY_HEX_LENGTH} hex characters (32 bytes); got ${hex.length}.`,
    );
  }
  return Buffer.from(hex, "hex");
}

function resolveKey(key?: string | Buffer): Buffer {
  if (Buffer.isBuffer(key)) {
    if (key.length !== 32) {
      throw new EncryptionError(`Encryption key must be 32 bytes; got ${key.length}.`);
    }
    return key;
  }
  return parseEncryptionKey(key ?? process.env.TOKEN_ENCRYPTION_KEY);
}

/** Encrypt UTF-8 plaintext into the versioned, self-describing payload. */
export function encryptSecret(plaintext: string, key?: string | Buffer): string {
  if (typeof plaintext !== "string" || plaintext.length === 0) {
    throw new EncryptionError("Cannot encrypt an empty value.");
  }
  const keyBuffer = resolveKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keyBuffer, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/**
 * Decrypt a payload produced by `encryptSecret`.
 * Throws `EncryptionError` for malformed payloads, wrong keys, or tampering.
 */
export function decryptSecret(payload: string, key?: string | Buffer): string {
  if (typeof payload !== "string" || payload.length === 0) {
    throw new EncryptionError("Cannot decrypt an empty value.");
  }
  const parts = payload.split(".");
  if (parts.length !== 4) {
    throw new EncryptionError("Malformed ciphertext: expected 4 dot-separated segments.");
  }
  const [version, ivPart, tagPart, dataPart] = parts as [string, string, string, string];
  if (version !== VERSION) {
    throw new EncryptionError(`Unsupported ciphertext version "${version}".`);
  }

  const iv = Buffer.from(ivPart, "base64url");
  const authTag = Buffer.from(tagPart, "base64url");
  const ciphertext = Buffer.from(dataPart, "base64url");
  if (iv.length !== IV_BYTES) throw new EncryptionError("Malformed ciphertext: bad IV length.");
  if (authTag.length !== TAG_BYTES) throw new EncryptionError("Malformed ciphertext: bad auth tag length.");

  const keyBuffer = resolveKey(key);
  try {
    const decipher = createDecipheriv(ALGORITHM, keyBuffer, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new EncryptionError("Decryption failed: wrong key or tampered ciphertext.");
  }
}

/**
 * Constant-time comparison used when validating OAuth state values.
 */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Convenience wrapper so callers never juggle raw keys in route handlers. */
export function encryptForVault(plaintext: string): string {
  return encryptSecret(plaintext, process.env.TOKEN_ENCRYPTION_KEY);
}

export function decryptFromVault(payload: string): string {
  return decryptSecret(payload, process.env.TOKEN_ENCRYPTION_KEY);
}
