import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthContext, getProfile } from "@/lib/auth";
import { decryptFromVault, safeEqual } from "@/lib/crypto";
import { appUrl, xPlatformClientSecret } from "@/lib/env";
import { OAUTH_STATE_COOKIE, decodeStateCookie, stateCookieOptions } from "@/lib/oauth-state";
import { isActiveSubscription } from "@/lib/plan";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { fetchXMe } from "@/lib/x-api";
import { exchangeCodeForToken, XOAuthError } from "@/lib/x-oauth";
import { persistCredentials } from "@/lib/x-tokens";
import type { XConnection } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * X OAuth callback.
 *
 * Security checks, in order:
 *  1. A verified Supabase user must own this request.
 *  2. The `state` query value must match the nonce in the encrypted cookie
 *     (constant-time compare) — this is the CSRF defense.
 *  3. The code is exchanged with the PKCE verifier from the same cookie.
 *
 * After that the tokens are encrypted with AES-256-GCM and only the ciphertext
 * reaches Postgres.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.redirect(new URL("/login?next=/dashboard", url.origin));
  }

  const cookieStore = await cookies();
  const sealed = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  const payload = decodeStateCookie(sealed);

  const clearAndRedirect = (to: string) => {
    const response = NextResponse.redirect(new URL(to, url.origin));
    response.cookies.set(OAUTH_STATE_COOKIE, "", { ...stateCookieOptions(appUrl().startsWith("https://")), maxAge: 0 });
    return response;
  };

  const fail = (message: string) =>
    clearAndRedirect(`/dashboard?error=${encodeURIComponent(message)}`);

  if (oauthError) return fail(`X returned: ${oauthError}`);
  if (!code || !state) return fail("X did not return an authorization code.");
  if (!payload) return fail("The OAuth session expired. Please try connecting again.");
  if (!safeEqual(state, payload.state)) return fail("OAuth state mismatch. Please try again.");

  try {
    const clientSecret =
      payload.mode === "byo"
        ? payload.encryptedClientSecret
          ? decryptFromVault(payload.encryptedClientSecret)
          : undefined
        : xPlatformClientSecret();

    const tokens = await exchangeCodeForToken({
      clientId: payload.clientId,
      clientSecret,
      code,
      codeVerifier: payload.codeVerifier,
    });

    const me = await fetchXMe({ accessToken: tokens.access_token });

    // Plan gate: a free account may hold exactly one X connection.
    const profile = await getProfile(auth.supabase, auth.user.id);
    const pro = isActiveSubscription(profile);

    const { data: existing } = await auth.supabase
      .from("x_connections")
      .select("id, x_user_id")
      .eq("user_id", auth.user.id);

    const alreadyConnected = (existing ?? []).some(
      (row: Pick<XConnection, "id" | "x_user_id">) => row.x_user_id === me.id,
    );

    if (!pro && !alreadyConnected && (existing?.length ?? 0) >= 1) {
      return fail("The free plan supports one X account. Upgrade to Pro for unlimited accounts.");
    }

    const { data: connection, error: connectionError } = await auth.supabase
      .from("x_connections")
      .upsert(
        {
          user_id: auth.user.id,
          x_user_id: me.id,
          x_username: me.username,
          display_name: me.name,
          avatar_url: me.profile_image_url ?? null,
          auth_mode: payload.mode,
          byo_client_id: payload.mode === "byo" ? payload.clientId : null,
          sync_status: "idle",
          last_error: null,
        },
        { onConflict: "user_id,x_user_id" },
      )
      .select("id")
      .single<{ id: string }>();

    if (connectionError || !connection) {
      return fail("Could not save the X connection. Please try again.");
    }

    await persistCredentials({
      admin: getAdminSupabase(),
      connectionId: connection.id,
      tokens,
      byoClientSecret:
        payload.mode === "byo" && clientSecret ? clientSecret : null,
    });

    return clearAndRedirect(`/dashboard?connected=@${encodeURIComponent(me.username)}`);
  } catch (error) {
    if (error instanceof XOAuthError) {
      console.error("[x/oauth/callback] token exchange failed", error.status, error.body?.slice(0, 200));
      return fail("X rejected the authorization. Check the app's callback URL and scopes.");
    }
    console.error("[x/oauth/callback] unexpected failure", error instanceof Error ? error.message : error);
    return fail("Connecting your X account failed. Please try again.");
  }
}
