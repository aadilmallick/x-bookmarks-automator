import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CircleCheck, TriangleAlert } from "lucide-react";
import { BillingView } from "@/components/billing-view";
import { ThemeToggle } from "@/components/theme-toggle";
import { getAuthContext, getProfile } from "@/lib/auth";
import { isActiveSubscription } from "@/lib/plan";
import type { Profile } from "@/lib/types";

export const metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; canceled?: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect("/login?next=/billing");

  const params = await searchParams;
  const { supabase, user } = auth;

  const [profile, connectionsCount, bookmarksCount] = await Promise.all([
    getProfile(supabase, user.id),
    supabase.from("x_connections").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);

  const resolved: Profile =
    profile ?? {
      id: user.id,
      email: user.email ?? "",
      stripe_customer_id: null,
      subscription_status: "free",
      subscription_tier: "free",
      current_period_end: null,
      created_at: new Date().toISOString(),
    };

  return (
    <div className="min-h-dvh bg-[var(--background)]">
      <header className="border-b bg-[var(--surface)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to vault
          </Link>
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold tracking-tight">Billing</span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-5 py-8">
        {params.success ? (
          <p className="flex items-start gap-2 rounded-lg border border-[var(--success)]/40 bg-[var(--success)]/10 px-4 py-2.5 text-[13px] text-[var(--success)]">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Checkout complete. Pro features unlock as soon as Stripe confirms the subscription
            (usually within a few seconds).
          </p>
        ) : null}
        {params.canceled ? (
          <p className="flex items-start gap-2 rounded-lg border bg-[var(--surface)] px-4 py-2.5 text-[13px] text-[var(--muted)]">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Checkout canceled — nothing was charged.
          </p>
        ) : null}

        <BillingView
          profile={resolved}
          usage={{
            connections: connectionsCount.count ?? 0,
            bookmarks: bookmarksCount.count ?? 0,
          }}
          isPro={isActiveSubscription(resolved)}
        />
      </main>
    </div>
  );
}
