"use client";

import Link from "next/link";
import { Globe, Loader2, Mail } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { errorMessage } from "@/components/lib/client-api";

/**
 * Supabase Auth entry point.
 *
 * Email uses a magic link, which avoids storing passwords entirely. The
 * redirect target is the server-side /auth/callback route that exchanges the
 * PKCE code for a cookie session.
 */
export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"email" | "google" | "github" | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function redirectTo(): string {
    const target = `${window.location.origin}/auth/callback`;
    return `${target}?next=${encodeURIComponent(next)}`;
  }

  async function sendMagicLink(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy("email");
    try {
      const supabase = getBrowserSupabase();
      const { error: signInError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo() },
      });
      if (signInError) throw signInError;
      setSent(true);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function oauth(provider: "google" | "github") {
    setError(null);
    setBusy(provider);
    try {
      const supabase = getBrowserSupabase();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: redirectTo() },
      });
      if (oauthError) throw oauthError;
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(null);
    }
  }

  if (sent) {
    return (
      <div className="rounded-lg border bg-[var(--surface)] p-5">
        <Mail className="mb-2 h-5 w-5 text-[var(--brand)]" aria-hidden />
        <h2 className="text-sm font-semibold">Check your inbox</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
          We sent a sign-in link to{" "}
          <span className="text-[var(--foreground)]">{email.trim()}</span>. It expires in an hour.
        </p>
        <button
          type="button"
          onClick={() => {
            setSent(false);
            setEmail("");
          }}
          className="mt-3 text-xs text-[var(--brand)] underline underline-offset-2"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={sendMagicLink} className="space-y-3">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={busy === "email"}
          disabled={!email.trim()}
        >
          Email me a sign-in link
        </Button>
      </form>

      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-[var(--muted)]">
        <span className="h-px flex-1 bg-[var(--border)]" />
        or
        <span className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => void oauth("google")}
          disabled={busy !== null}
        >
          {busy === "google" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <span aria-hidden className="text-xs font-bold">G</span>
          )}
          Google
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void oauth("github")}
          disabled={busy !== null}
        >
          {busy === "github" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Globe className="h-3.5 w-3.5" aria-hidden />
          )}
          GitHub
        </Button>
      </div>

      {/*
        Assent notice. Placed directly under the sign-in buttons and above the
        error slot so it is the last thing read before the commitment: a footer
        link alone is browsewrap, which *Specht* and *Nguyen* hold unenforceable
        (DOCS/business/02-contract-mechanics.md §2).
      */}
      <p className="text-[11px] leading-relaxed text-[var(--muted)]">
        By signing in you agree to the{" "}
        <Link href="/terms" className="text-[var(--foreground)] underline underline-offset-2">
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="text-[var(--foreground)] underline underline-offset-2">
          Privacy Policy
        </Link>
        . MarkVault reads your X bookmarks and never posts on your behalf.
      </p>

      {error ? (
        <p role="alert" className="rounded-md border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
