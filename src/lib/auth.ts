import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";
import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Identity helpers.
 *
 * `getSession()` is never used server-side: it trusts whatever is in the cookie.
 * `getUser()` round-trips to Supabase Auth and returns the verified user, which
 * is what every mutation must be gated on.
 */

export interface AuthContext {
  supabase: SupabaseClient;
  user: User;
}

/** Resolve the verified user for the current request, or null when anonymous. */
export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { supabase, user: data.user };
}

/** Load the caller's profile row (billing state lives here). */
export async function getProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle<Profile>();
  if (error) return null;
  return data;
}

/** Throwable guard for Server Actions and DAL functions. */
export class UnauthorizedError extends Error {
  constructor() {
    super("You must be signed in to do that.");
    this.name = "UnauthorizedError";
  }
}

export async function requireUser(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) throw new UnauthorizedError();
  return ctx;
}
