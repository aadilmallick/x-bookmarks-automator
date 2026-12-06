/**
 * Environment access.
 *
 * Every accessor is lazy and throws a descriptive error only when the variable
 * is actually needed. This keeps `next build` working in environments (CI,
 * preview containers) where some integrations are intentionally unconfigured.
 */

/** Read a required variable, treating empty strings as absent. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(
      `Missing required environment variable ${name}. See .env.example for the full list.`,
    );
  }
  return value;
}

/** Read an optional variable, returning undefined for absent/empty values. */
export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") return undefined;
  return value;
}

/** Public origin, without a trailing slash. */
export function appUrl(): string {
  const raw = optionalEnv("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function supabaseUrl(): string {
  return requireEnv("NEXT_PUBLIC_SUPABASE_URL");
}

export function supabasePublishableKey(): string {
  return requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
}

export function supabaseSecretKey(): string {
  return requireEnv("SUPABASE_SECRET_KEY");
}

export function tokenEncryptionKey(): string {
  return requireEnv("TOKEN_ENCRYPTION_KEY");
}

export function xPlatformClientId(): string {
  return requireEnv("X_PLATFORM_CLIENT_ID");
}

export function xPlatformClientSecret(): string {
  return requireEnv("X_PLATFORM_CLIENT_SECRET");
}

/**
 * Model id passed to the AI Gateway.
 *
 * Free-tier models keep development and CI at zero cost while exercising the
 * exact same code path as production models.
 *
 * `stealth/tinsel-alpha` is the default because it supports the Gateway's
 * structured output (responseFormat) path. `nvidia/nemotron-3.5-lightning-free`
 * rejects it, so `generateCategorization` transparently falls back to JSON text
 * for that model — both work, but tinsel avoids the extra round trip.
 */
export const DEFAULT_AI_MODEL = "stealth/tinsel-alpha";

export function aiModelId(): string {
  return optionalEnv("AI_GATEWAY_MODEL") ?? DEFAULT_AI_MODEL;
}

/**
 * Decision-model id used for per-bookmark routing.
 *
 * Jev is a decision model, not a chat model: it answers typed questions with
 * probabilities for ~170ms and a few hundred tokens per bookmark, which is what
 * makes hundreds of per-item routing decisions affordable.
 */
export const DEFAULT_DECISION_MODEL = "typesafe-ai/jev";

export function decisionModelId(): string {
  return optionalEnv("AI_DECISION_MODEL") ?? DEFAULT_DECISION_MODEL;
}

/**
 * Agent chat feature flag.
 *
 * Read only on the server and passed down as a prop, so the chat bundle is not
 * shipped (and the chat API 404s) when the flag is off.
 */
export function isAgentChatEnabled(): boolean {
  return optionalEnv("FEATURES_AGENT_CHAT") === "true";
}

export function stripeSecretKey(): string {
  return requireEnv("STRIPE_SECRET_KEY");
}

export function stripeWebhookSecret(): string {
  return requireEnv("STRIPE_WEBHOOK_SECRET");
}

export function stripePriceId(): string {
  return requireEnv("STRIPE_PRICE_ID");
}

/** True when every Supabase variable needed to talk to the database is set. */
export function isSupabaseConfigured(): boolean {
  return Boolean(optionalEnv("NEXT_PUBLIC_SUPABASE_URL") && optionalEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"));
}
