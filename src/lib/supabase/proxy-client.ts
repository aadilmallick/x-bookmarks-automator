import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

export interface ProxySupabase {
  supabase: SupabaseClient;
  /** The response carrying any refreshed auth cookies. */
  response: NextResponse;
}

/**
 * Build a Supabase client for `proxy.ts`.
 *
 * Cookies are written to BOTH `request.cookies` and `response.cookies`:
 *   - the response copy is what the browser stores (session refresh), and
 *   - the request copy is what the current render sees, which prevents the
 *     classic "refreshed token not visible until next navigation" bug.
 */
export function createProxySupabaseClient(
  request: NextRequest,
  url: string,
  key: string,
): ProxySupabase {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  return { supabase, response };
}
