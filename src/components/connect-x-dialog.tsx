"use client";

import { KeyRound, Rocket, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { apiFetch, errorMessage } from "@/components/lib/client-api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Mode = "platform" | "byo";

/**
 * Connecting an account has two paths with identical OAuth mechanics:
 *  1. Platform app — one click, and the app pays X for the reads.
 *  2. BYO developer app — the user pastes their own client id/secret, and X
 *     bills their own developer account instead.
 */
export function ConnectXDialog({
  open,
  onClose,
  platformConfigured,
}: {
  open: boolean;
  onClose: () => void;
  platformConfigured: boolean;
}) {
  const [mode, setMode] = useState<Mode>("platform");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function startByo() {
    if (!clientId.trim() || !clientSecret.trim()) return;
    setBusy(true);
    try {
      const { redirectUrl } = await apiFetch<{ redirectUrl: string }>(
        "/api/x/connections/byo/init",
        { method: "POST", body: { clientId: clientId.trim(), clientSecret: clientSecret.trim() } },
      );
      window.location.href = redirectUrl;
    } catch (error) {
      toast.push(errorMessage(error), "error");
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Connect an X account"
      description="MarkVault reads only your bookmarks. It never posts, likes, or follows."
      footer={
        mode === "platform" ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!platformConfigured}
              onClick={() => {
                // Full navigation is required: this is a server route that 302s to X.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.href = "/api/x/oauth/start?mode=platform";
              }}
            >
              Continue to X
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!clientId.trim() || !clientSecret.trim()}
              onClick={startByo}
            >
              Authorize with your app
            </Button>
          </>
        )
      }
    >
      <div
        role="tablist"
        aria-label="Connection method"
        className="mb-4 grid grid-cols-2 gap-1 rounded-lg border p-1"
      >
        {(
          [
            { key: "platform", label: "1-click", icon: Rocket },
            { key: "byo", label: "Your own X app", icon: KeyRound },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={mode === tab.key}
            onClick={() => setMode(tab.key)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
              mode === tab.key
                ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                : "text-[var(--muted)] hover:bg-[var(--surface-alt)]",
            )}
          >
            <tab.icon className="h-3.5 w-3.5" aria-hidden />
            {tab.label}
          </button>
        ))}
      </div>

      {mode === "platform" ? (
        <div className="space-y-3 text-xs leading-relaxed text-[var(--muted)]">
          <p>
            You&apos;ll be sent to X to approve read-only access to{" "}
            <span className="text-[var(--foreground)]">your bookmarks, profile, and posts</span>. We
            request <code className="rounded bg-[var(--surface-alt)] px-1 py-0.5">bookmark.read</code>,{" "}
            <code className="rounded bg-[var(--surface-alt)] px-1 py-0.5">tweet.read</code>,{" "}
            <code className="rounded bg-[var(--surface-alt)] px-1 py-0.5">users.read</code> and{" "}
            <code className="rounded bg-[var(--surface-alt)] px-1 py-0.5">offline.access</code>.
          </p>
          <p className="flex items-start gap-2 rounded-md border bg-[var(--surface-alt)] px-3 py-2">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden />
            <span>
              Tokens are encrypted with AES-256-GCM before they touch the database, and only your
              server session can read them.
            </span>
          </p>
          {!platformConfigured ? (
            <p className="rounded-md border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-[var(--danger)]">
              1-click connect is not configured on this deployment. Set X_PLATFORM_CLIENT_ID and
              X_PLATFORM_CLIENT_SECRET, or use your own X app.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            Create an app at{" "}
            <a
              href="https://console.x.com"
              target="_blank"
              rel="noreferrer noopener"
              className="text-[var(--brand)] underline underline-offset-2"
            >
              console.x.com
            </a>{" "}
            with the OAuth 2.0 redirect URL{" "}
            <code className="break-all rounded bg-[var(--surface-alt)] px-1 py-0.5 text-[11px]">
              {typeof window === "undefined" ? "/api/x/oauth/callback" : `${window.location.origin}/api/x/oauth/callback`}
            </code>
            , then paste its credentials here. X bills your own developer account for reads.
          </p>
          <div>
            <Label htmlFor="byo-client-id">Client ID</Label>
            <Input
              id="byo-client-id"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="e.g. c2FtcGxlLWNsaWVudC1pZA"
            />
          </div>
          <div>
            <Label htmlFor="byo-client-secret">Client secret</Label>
            <Input
              id="byo-client-secret"
              type="password"
              value={clientSecret}
              onChange={(event) => setClientSecret(event.target.value)}
              autoComplete="new-password"
              spellCheck={false}
              placeholder="••••••••••••••••"
            />
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Sent once, encrypted, and stored only in the server-side vault.
            </p>
          </div>
        </div>
      )}
    </Dialog>
  );
}
