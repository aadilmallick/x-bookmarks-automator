import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, optionalEnv } from "@/lib/env";
import { createProxySupabaseClient } from "@/lib/supabase/proxy-client";

/**
 * Next.js 16 proxy (the `middleware.ts` successor).
 *
 * Responsibilities, in order:
 *   1. Refresh the Supabase session cookie on every navigation.
 *   2. Verify the JWT locally via `getClaims()` (WebCrypto + JWKS, no network
 *      round trip in the common case).
 *   3. Redirect anonymous visitors away from protected pages.
 *
 * It deliberately does NOT authorise data access: route handlers and server
 * components call `getUser()` themselves.
 */

const PROTECTED_PREFIXES = ["/dashboard", "/billing", "/settings"];
const AUTH_PAGES = ["/login"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Without Supabase configured (e.g. a bare `next build`), pass through.
  if (!isSupabaseConfigured()) return NextResponse.next();

  const { supabase, response } = createProxySupabaseClient(
    request,
    optionalEnv("NEXT_PUBLIC_SUPABASE_URL") ?? "",
    optionalEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ?? "",
  );

  // IMPORTANT: keep this call between client creation and the response return.
  // Removing it can cause users to be randomly logged out.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims?.sub);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !isAuthenticated) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (isAuthenticated && AUTH_PAGES.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Run on everything except static assets, image optimisation, favicon and
     * the Workflow SDK's internal run/step endpoints. Those requests carry a
     * body the SDK reads; touching them here detaches the ArrayBuffer and
     * breaks local-world queueing.
     *
     * API routes are included so cookies are refreshed for fetch() calls too.
     */
    "/((?!_next/static|_next/image|favicon.ico|\\.well-known/workflow/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
