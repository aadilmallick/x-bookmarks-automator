import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { StructuredData } from "@/components/structured-data";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { getAuthContext } from "@/lib/auth";
import { softwareApplicationSchema, structuredDataGraph } from "@/lib/seo";

/**
 * Pricing page.
 *
 * This exists because the price was only ever a line of text in the middle of the
 * homepage: an assistant answering "how much does MarkVault cost" had no page to
 * cite, and the AEO site check flagged `/pricing` as a 404. The numbers are the
 * same ones in terms §4 and `src/lib/seo.ts` — change all three together.
 */

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "MarkVault pricing: a free plan with 1 X account and 100 saved bookmarks, and Pro at $5 per month for unlimited accounts, AI triage, media archiving and export. Cancel any time.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    url: "/pricing",
    title: "MarkVault pricing — free to start, $5 a month for Pro",
    description:
      "Free: 1 X account and 100 saved bookmarks. Pro: $5 per month for unlimited accounts, AI triage and briefs, media archiving, and Markdown/JSON/CSV export.",
  },
};

const FREE = [
  "1 connected X account",
  "Up to 100 stored bookmarks",
  "Folders, tags and full-text search",
  "Read-only access, revocable from Settings",
];

const PRO = [
  "Unlimited connected X accounts",
  "No cap on stored bookmarks",
  "AI triage, auto-tagging and reading briefs",
  "Media archiving that survives deletion",
  "Markdown, JSON and CSV export",
];

const QUESTIONS = [
  {
    q: "Do I have to give MarkVault my X password?",
    a: "No. You authorize read-only access through X's own OAuth screen, so MarkVault never sees your password and can never post, like, follow or message for you. The access token is encrypted with AES-256-GCM before it is stored.",
  },
  {
    q: "What happens to a bookmark when the original post is deleted?",
    a: "On Pro, images and video thumbnails are copied into your private storage during sync, so the card keeps what it had the day you saved it. On Free, the post's text is kept but remote media can disappear with the original.",
  },
  {
    q: "Can I leave and take my bookmarks with me?",
    a: "Yes. Export the whole vault as Markdown, JSON or CSV at any time, without asking. Deleting the account removes the bookmarks, the archived media and the stored X tokens — the request is prepared in Settings → Delete account.",
  },
];

export default async function PricingPage() {
  const auth = await getAuthContext();
  const signedIn = auth !== null;
  const cta = signedIn ? "/dashboard" : "/login";

  return (
    <div className="min-h-dvh bg-[var(--background)]">
      <StructuredData graph={structuredDataGraph(softwareApplicationSchema())} />

      <header className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          MarkVault
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href={cta}>
            <Button variant="primary" size="sm">
              {signedIn ? "Open vault" : "Start free"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 pb-20">
        <section className="border-b py-12">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--muted)]">
            Pricing
          </p>
          <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-[1.1] tracking-tight sm:text-5xl">
            Free to start.
            <br />
            <span className="text-[var(--muted)]">$5 a month to stop thinking about caps.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-[var(--muted)] sm:text-base">
            One price, no seats, no annual lock-in. The free plan is a real plan: it syncs, files and
            searches. Pro lifts the account and bookmark caps and turns on the AI and media features
            that cost money to run.
          </p>
        </section>

        <section aria-label="Plans" className="grid gap-4 border-b py-10 sm:grid-cols-2">
          <article className="rounded-xl border bg-[var(--surface)] p-6">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
              Free
            </h2>
            <p className="mt-3 font-serif text-4xl tracking-tight">$0</p>
            <p className="mt-1 text-[12px] text-[var(--muted)]">No card required.</p>
            <ul className="mt-5 space-y-2">
              {FREE.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] leading-relaxed">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden />
                  <span className="text-[var(--muted)]">{item}</span>
                </li>
              ))}
            </ul>
            <Link href={cta} className="mt-6 block">
              <Button variant="secondary" className="w-full">
                {signedIn ? "Open your vault" : "Create a free account"}
              </Button>
            </Link>
          </article>

          <article className="rounded-xl border border-[var(--brand)]/40 bg-[var(--surface)] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                Pro
              </h2>
              <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--brand)]">
                Monthly
              </span>
            </div>
            <p className="mt-3 font-serif text-4xl tracking-tight">
              $5<span className="text-sm text-[var(--muted)]">/month</span>
            </p>
            <p className="mt-1 text-[12px] text-[var(--muted)]">
              Billed through Stripe. Cancel from Billing at any time.
            </p>
            <ul className="mt-5 space-y-2">
              {PRO.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] leading-relaxed">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden />
                  <span className="text-[var(--muted)]">{item}</span>
                </li>
              ))}
            </ul>
            <Link href={signedIn ? "/billing" : cta} className="mt-6 block">
              <Button variant="primary" className="w-full">
                {signedIn ? "Upgrade in Billing" : "Start free, upgrade later"}
              </Button>
            </Link>
          </article>
        </section>

        <section aria-label="Questions" className="py-10">
          <h2 className="font-serif text-2xl tracking-tight">Before you commit</h2>
          <dl className="mt-5 space-y-5">
            {QUESTIONS.map((question) => (
              <div key={question.q}>
                <dt className="text-[13px] font-semibold tracking-tight">{question.q}</dt>
                <dd className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-[var(--muted)]">
                  {question.a}
                </dd>
              </div>
            ))}
          </dl>

          <p className="mt-8 text-[12px] leading-relaxed text-[var(--muted)]">
            The binding terms are in the{" "}
            <Link href="/terms" className="text-[var(--foreground)] underline underline-offset-2">
              Terms of Service
            </Link>{" "}
            (§4 covers plans and cancellation), and what happens to your data is in the{" "}
            <Link href="/privacy" className="text-[var(--foreground)] underline underline-offset-2">
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
