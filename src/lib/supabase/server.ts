import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabasePublishableKey, supabaseUrl } from "@/lib/env";

/**
 * Supabase client bound to the current request's auth cookies.
 *
 * Uses the `getAll`/`setAll` cookie adapter (the `get`/`set`/`remove` triple is
 * deprecated in @supabase/ssr). Every query through this client runs as the
 * signed-in user, so Postgres RLS is the enforcement layer.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. proxy.ts refreshes the
          // session before render, so this is safe to swallow here.
        }
      },
    },
  });
}
