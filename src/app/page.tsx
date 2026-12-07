import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  BookmarkCheck,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { StructuredData } from "@/components/structured-data";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { getAuthContext } from "@/lib/auth";
import { softwareApplicationSchema, structuredDataGraph } from "@/lib/seo";

/**
 * Landing page.
 *
 * Deliberately short: one proposition, three concrete capabilities, one action.
 * Signed-in visitors get sent to the workspace instead of a second sign-up CTA.
 */

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/" },
};

const FEATURES = [
  {
    icon: Layers,
    kicker: "01",
    title: "Every account, one vault",
    body: "Connect multiple X accounts and search them together. Folders and tags stay yours across all of them, with an account badge on every card so you always know where a save came from.",
  },
  {
    icon: Sparkles,
    kicker: "02",
    title: "AI triage that respects your system",
    body: "New saves land in an Inbox. AI matches them against the folders you already have, writes a one-line summary, applies two to four tags, and suggests an Eisenhower quadrant.",
  },
  {
    icon: ShieldCheck,
    kicker: "03",
    title: "Survives the delete",
    body: "Images and video thumbnails are copied into your private storage during sync. When the author deletes the post, your save still has everything it had the day you found it.",
  },
];

export default async function LandingPage() {
  const auth = await getAuthContext();
  const signedIn = auth !== null;

  return (
    <div className="min-h-dvh bg-[var(--background)]">
      <StructuredData graph={structuredDataGraph(softwareApplicationSchema())} />
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <span className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-tight">MarkVault</span>
          <span className="hidden text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--muted)] sm:inline">
            for X
          </span>
        </span>
        <nav className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/pricing"
            className="hidden rounded-md px-3 py-1.5 text-[13px] text-[var(--muted)] transition-colors hover:text-[var(--foreground)] sm:block"
          >
            Pricing
          </Link>
          <Link
            href={signedIn ? "/dashboard" : "/login"}
            className="rounded-md px-3 py-1.5 text-[13px] text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            {signedIn ? "Open vault" : "Sign in"}
          </Link>
          <Link href={signedIn ? "/dashboard" : "/login"}>
            <Button variant="primary" size="sm">
              {signedIn ? "Go to dashboard" : "Start free"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-6">
        <section className="border-b py-16 sm:py-24">
          <p className="mb-4 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--muted)]">
            <BookmarkCheck className="h-3.5 w-3.5" aria-hidden />
            A private vault for your X bookmarks
          </p>
          <h1 className="max-w-3xl font-serif text-4xl leading-[1.08] tracking-tight sm:text-6xl">
            Your bookmarks are a graveyard.
            <br />
            <span className="text-[var(--muted)]">Make them a library.</span>
          </h1>
          <p className="mt-6 max-w-xl text-sm leading-relaxed text-[var(--muted)] sm:text-base">
            MarkVault pulls every saved post from every X account you own, files them with AI,
            keeps the media even after the original is deleted, and exports the whole thing as
            Markdown whenever you want to leave.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={signedIn ? "/dashboard" : "/login"}>
              <Button variant="primary">
                {signedIn ? "Open your vault" : "Connect your first account"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </Link>
            <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <Zap className="h-3.5 w-3.5" aria-hidden />
              Free plan: 1 account, 100 saves. Pro is $5/month.
            </span>
          </div>
        </section>

        <section aria-label="Features" className="grid gap-px border-b py-0 sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <article key={feature.kicker} className="border-b px-0 py-8 sm:border-b-0 sm:px-6 sm:first:pl-0 sm:last:pr-0">
              <div className="mb-3 flex items-center gap-2">
                <feature.icon className="h-4 w-4 text-[var(--brand)]" aria-hidden />
                <span className="text-[10px] font-semibold tracking-[0.18em] text-[var(--muted)]">
                  {feature.kicker}
                </span>
              </div>
              <h2 className="text-sm font-semibold tracking-tight">{feature.title}</h2>
              <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">{feature.body}</p>
            </article>
          ))}
        </section>

        <section className="grid gap-8 py-16 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <h2 className="font-serif text-2xl tracking-tight sm:text-3xl">
              Three steps, then it runs itself.
            </h2>
            <ol className="mt-4 space-y-2 text-[13px] text-[var(--muted)]">
              <li>
                <span className="mr-2 font-mono text-[11px] text-[var(--brand)]">01</span>
                Authorize read-only access to your bookmarks (or plug in your own X app).
              </li>
              <li>
                <span className="mr-2 font-mono text-[11px] text-[var(--brand)]">02</span>
                Sync. Media is archived, duplicates are skipped, your plan caps are respected.
              </li>
              <li>
                <span className="mr-2 font-mono text-[11px] text-[var(--brand)]">03</span>
                Run AI triage on the Inbox, or file things yourself with 1–9 shortcuts.
              </li>
            </ol>
          </div>
          <div className="rounded-lg border bg-[var(--surface)] p-5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Pro</p>
            <p className="mt-1 font-serif text-3xl tracking-tight">
              $5<span className="text-sm text-[var(--muted)]">/mo</span>
            </p>
            <ul className="mt-3 space-y-1 text-[12px] text-[var(--muted)]">
              <li>Unlimited accounts</li>
              <li>AI triage &amp; reading briefs</li>
              <li>Media archiving</li>
              <li>Markdown / JSON / CSV export</li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-5 text-[11px] text-[var(--muted)]">
          <span>MarkVault — a private bookmark vault for X.</span>
          <nav aria-label="Legal" className="flex items-center gap-4">
            <Link href="/pricing" className="transition-colors hover:text-[var(--foreground)]">
              Pricing
            </Link>
            <Link href="/terms" className="transition-colors hover:text-[var(--foreground)]">
              Terms
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-[var(--foreground)]">
              Privacy
            </Link>
            <span>Tokens encrypted with AES-256-GCM.</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
