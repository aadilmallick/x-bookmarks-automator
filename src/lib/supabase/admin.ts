import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseSecretKey, supabaseUrl } from "@/lib/env";

let adminClient: SupabaseClient | undefined;

/**
 * Service-role Supabase client.
 *
 * Bypasses RLS, so it is only used where RLS structurally cannot help:
 *   - reading/writing `x_connection_secrets` and `stripe_events` (no policies)
 *   - uploading archived media on behalf of a user whose identity is already
 *     established by the surrounding request
 *
 * Never import this from a Client Component: the `server-only` guard above
 * turns that into a build error.
 */
export function getAdminSupabase(): SupabaseClient {
  if (adminClient) return adminClient;

  adminClient = createClient(supabaseUrl(), supabaseSecretKey(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return adminClient;
}
