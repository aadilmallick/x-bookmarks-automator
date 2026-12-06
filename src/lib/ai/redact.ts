/**
 * Redaction for prompt payloads.
 *
 * Bookmark text is not just attacker-controlled, it is also frequently full of
 * other people's secrets: an email address, a phone number, a pasted API key, a
 * signed URL. None of that is needed to decide a folder or a tag, so it is
 * stripped before the text leaves the process.
 *
 * Deliberately conservative: only shapes that are unambiguous enough to remove
 * without breaking meaning. Ordinary prose, numbers, handles and links survive.
 */

export const REDACTED = "[redacted]";

/** Pasted provider credentials. Long enough to be a key, not a word. */
const CREDENTIAL_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/g, // OpenAI / Anthropic style
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, // GitHub tokens
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, // Slack
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
];

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

/**
 * A phone number: 9–15 digits with optional spaces, dots, dashes or brackets.
 * Guarded by a digit count so `2024-01-31` and version numbers are left alone.
 */
const PHONE_CANDIDATE = /\+?\d[\d\s().-]{7,}\d/g;

/** URL query values whose key says they are a secret. */
const SECRET_QUERY = /([?&])(token|key|secret|password|pass|sig|signature|auth)=([^&\s]+)/gi;

function redactPhones(text: string): string {
  return text.replace(PHONE_CANDIDATE, (match) => {
    const digits = match.replace(/\D/g, "");
    // Year ranges, prices, tweet ids and dates stay as they are.
    if (digits.length < 9 || digits.length > 15) return match;
    if (/^\d{4}-\d{2}-\d{2}$/.test(match.trim())) return match;
    return REDACTED;
  });
}

/**
 * Strip emails, phone numbers, credentials and secret query params.
 *
 * Idempotent: redacting an already-redacted string changes nothing, which makes
 * it safe to apply at more than one layer.
 */
export function redactSensitive(text: string): string {
  if (!text) return text;

  let output = text;
  for (const pattern of CREDENTIAL_PATTERNS) output = output.replace(pattern, REDACTED);
  output = output.replace(EMAIL_PATTERN, REDACTED);
  output = output.replace(SECRET_QUERY, `$1$2=${REDACTED}`);
  output = redactPhones(output);
  return output;
}

/** Redact a prompt payload's free-text field, preserving null. */
export function redactOptional(text: string | null | undefined): string | null {
  return typeof text === "string" ? redactSensitive(text) : null;
}
