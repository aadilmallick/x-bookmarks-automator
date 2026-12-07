import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AccountDeletion } from "@/components/account-deletion";
import { AiSettings } from "@/components/ai/ai-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { getAuthContext, getProfile } from "@/lib/auth";
import { appUrl, contactEmail } from "@/lib/env";
import { isActiveSubscription } from "@/lib/plan";
import type { Profile } from "@/lib/types";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const auth = await getAuthContext();
  if (!auth) redirect("/login?next=/settings");

  const { supabase, user } = auth;
  const profile = await getProfile(supabase, user.id);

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
            <span className="text-[13px] font-semibold tracking-tight">Settings</span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-5 py-8">
        <AiSettings
          email={resolved.email}
          aiEnabled={resolved.ai_enabled !== false}
          autoOrganizeAfterSync={resolved.auto_organize_after_sync === true}
          isPro={isActiveSubscription(resolved)}
        />

        <AccountDeletion
          accountEmail={resolved.email || user.email || ""}
          userId={user.id}
          contactEmail={contactEmail()}
          appUrl={appUrl()}
          requestedAt={new Date().toISOString()}
        />
      </main>
    </div>
  );
}
