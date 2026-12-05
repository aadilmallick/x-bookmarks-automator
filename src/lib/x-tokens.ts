import { decryptFromVault, encryptForVault } from "@/lib/crypto";
import { optionalEnv, xPlatformClientId, xPlatformClientSecret } from "@/lib/env";
import { isTokenExpired, refreshAccessToken, tokenExpiryDate, type XTokenSet } from "@/lib/x-oauth";
import type { XConnection } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The vault boundary.
 *
 * Tokens are stored only as AES-256-GCM ciphertext in `x_connection_secrets`,
 * which has RLS enabled and no policies, so all access goes through the
 * service-role client. X rotates the refresh token on every use, so a refresh
 * that is not persisted immediately will lock the user out of their account.
 */

export interface StoredCredentials {
  accessToken: string;
  refreshToken: string;
  byoClientSecret: string | null;
  expiresAt: string;
}

export async function loadCredentials(
  admin: SupabaseClient,
  connectionId: string,
): Promise<StoredCredentials | null> {
  const { data, error } = await admin
    .from("x_connection_secrets")
    .select("encrypted_access_token, encrypted_refresh_token, encrypted_byo_client_secret, token_expires_at")
    .eq("connection_id", connectionId)
    .maybeSingle<{
      encrypted_access_token: string;
      encrypted_refresh_token: string;
      encrypted_byo_client_secret: string | null;
      token_expires_at: string;
    }>();

  if (error || !data) return null;

  return {
    accessToken: decryptFromVault(data.encrypted_access_token),
    refreshToken: decryptFromVault(data.encrypted_refresh_token),
    byoClientSecret: data.encrypted_byo_client_secret
      ? decryptFromVault(data.encrypted_byo_client_secret)
      : null,
    expiresAt: data.token_expires_at,
  };
}

export interface PersistCredentialsArgs {
  admin: SupabaseClient;
  connectionId: string;
  tokens: XTokenSet;
  /** Only on the first write of a BYO handshake. */
  byoClientSecret?: string | null;
}

export async function persistCredentials({
  admin,
  connectionId,
  tokens,
  byoClientSecret,
}: PersistCredentialsArgs): Promise<void> {
  const row: Record<string, unknown> = {
    connection_id: connectionId,
    encrypted_access_token: encryptForVault(tokens.access_token),
    encrypted_refresh_token: encryptForVault(tokens.refresh_token),
    token_expires_at: tokenExpiryDate(tokens.expires_in || 7200).toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (byoClientSecret !== undefined && byoClientSecret !== null) {
    row.encrypted_byo_client_secret = encryptForVault(byoClientSecret);
  }

  const { error } = await admin
    .from("x_connection_secrets")
    .upsert(row, { onConflict: "connection_id" });
  if (error) throw new Error(`Failed to persist X credentials: ${error.message}`);
}

/** Resolve which OAuth client a connection uses. */
export function clientForConnection(connection: Pick<XConnection, "auth_mode" | "byo_client_id">, byoClientSecret: string | null):
  { clientId: string; clientSecret?: string } {
  if (connection.auth_mode === "byo") {
    if (!connection.byo_client_id) {
      throw new Error("This connection is missing its BYO client id. Reconnect the account.");
    }
    return { clientId: connection.byo_client_id, clientSecret: byoClientSecret ?? undefined };
  }
  return { clientId: xPlatformClientId(), clientSecret: xPlatformClientSecret() };
}

export interface FreshToken {
  accessToken: string;
  refreshed: boolean;
}

/**
 * Return a usable access token, refreshing proactively within 2 minutes of
 * expiry and always persisting the rotated refresh token.
 */
export async function ensureFreshToken(args: {
  admin: SupabaseClient;
  connection: Pick<XConnection, "id" | "auth_mode" | "byo_client_id">;
  fetchImpl?: typeof fetch;
}): Promise<FreshToken> {
  const { admin, connection, fetchImpl } = args;
  const stored = await loadCredentials(admin, connection.id);
  if (!stored) {
    throw new Error("No credentials found for this X connection. Reconnect the account.");
  }

  if (!isTokenExpired(stored.expiresAt)) {
    return { accessToken: stored.accessToken, refreshed: false };
  }

  const client = clientForConnection(connection, stored.byoClientSecret);
  const tokens = await refreshAccessToken({
    ...client,
    refreshToken: stored.refreshToken,
    fetchImpl,
  });

  await persistCredentials({ admin, connectionId: connection.id, tokens });
  return { accessToken: tokens.access_token, refreshed: true };
}

/** Whether the platform app is configured for 1-click OAuth. */
export function isPlatformOAuthConfigured(): boolean {
  return Boolean(optionalEnv("X_PLATFORM_CLIENT_ID") && optionalEnv("X_PLATFORM_CLIENT_SECRET"));
}
