import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Supabase OAuth / magic-link callback.
 *
 * The PKCE code is exchanged server-side so the session cookies are written by
 * the server client (the browser client cannot set HttpOnly cookies).
 */

function safeNext(raw: string | null): string {
  if (!raw) return "/dashboard";
  // Only same-origin absolute paths; rejects "//evil.com" and "https://evil.com".
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  return raw;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=missing_code", url.origin));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL("/login?error=exchange_failed", url.origin));
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
