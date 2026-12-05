"use client";

import { Check, CreditCard, ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { apiFetch, errorMessage } from "@/components/lib/client-api";
import type { Profile } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export function BillingView({
  profile,
  usage,
  isPro,
}: {
  profile: Profile;
  usage: { connections: number; bookmarks: number };
  isPro: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<"checkout" | "portal" | null>(null);

  async function go(kind: "checkout" | "portal") {
    setBusy(kind);
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/stripe/${kind}`, {
        method: "POST",
        body: {},
      });
      window.location.assign(url);
    } catch (error) {
      toast.push(errorMessage(error), "error");
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-lg border bg-[var(--surface)]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold tracking-tight">
              {isPro ? "Pro plan" : "Free plan"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {isPro
                ? `Renews ${formatDate(profile.current_period_end)} · $5/month`
                : "1 account, 100 saved bookmarks, no AI triage."}
            </p>
          </div>
          <Badge tone={isPro ? "success" : "neutral"}>
            {profile.subscription_status === "past_due" ? "payment past due" : profile.subscription_status}
          </Badge>
        </div>

        <dl className="grid grid-cols-2 divide-x border-b sm:grid-cols-4">
          <div className="px-5 py-4">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--muted)]">X accounts</dt>
            <dd className="mt-1 text-lg tabular-nums">
              {usage.connections}
              <span className="text-xs text-[var(--muted)]"> / {isPro ? "∞" : "1"}</span>
            </dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Saved</dt>
            <dd className="mt-1 text-lg tabular-nums">
              {usage.bookmarks}
              <span className="text-xs text-[var(--muted)]"> / {isPro ? "∞" : "100"}</span>
            </dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--muted)]">AI triage</dt>
            <dd className="mt-1 text-sm">{isPro ? "Included" : "Not included"}</dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Media archive</dt>
            <dd className="mt-1 text-sm">{isPro ? "Included" : "Not included"}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          {isPro ? (
            <Button variant="secondary" loading={busy === "portal"} onClick={() => void go("portal")}>
              <CreditCard className="h-3.5 w-3.5" aria-hidden />
              Manage subscription
            </Button>
          ) : (
            <Button variant="primary" loading={busy === "checkout"} onClick={() => void go("checkout")}>
              Subscribe for $5/month
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Button>
          )}
          <p className="text-[11px] text-[var(--muted)]">
            Billing is handled by Stripe. Cancel any time from the portal.
          </p>
        </div>
      </section>

      <section className="rounded-lg border bg-[var(--surface)] px-5 py-4">
        <h2 className="text-sm font-semibold tracking-tight">What Pro changes</h2>
        <ul className="mt-3 grid gap-2 text-[13px] text-[var(--muted)] sm:grid-cols-2">
          {[
            "Unlimited connected X accounts",
            "AI auto-filing, tagging and summaries",
            "Media archived before tweets disappear",
            "800 bookmarks per platform sync (unlimited with your own X app)",
            "Reading briefs saved as Markdown",
            "Obsidian / JSON / CSV export",
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
