import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { contactEmail } from "@/lib/env";

/**
 * Shared shell for the legal pages.
 *
 * `/terms` and `/privacy` are public, unauthenticated pages that both X's app
 * review and Stripe's dashboard require to be reachable. They therefore get
 * their own minimal layout instead of the workspace chrome in `(app)`, and are
 * deliberately static — nothing here reads cookies or a session.
 *
 * The support address is the only contact point the policies promise, so both
 * pages read it from this one constant, which in turn comes from `CONTACT_EMAIL`
 * (`src/lib/env.ts`). Legal contact addresses change when a company does; that
 * must be a variable change, not a two-file edit that can drift.
 */
export const LEGAL_CONTACT_EMAIL = contactEmail();

export const LEGAL_UPDATED = "December 7, 2026";

export function LegalPage({
  eyebrow,
  title,
  intro,
  updated,
  sections,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  updated: string;
  sections: readonly { id: string; label: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-[var(--background)]">
      <header className="border-b bg-[var(--surface)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            MarkVault
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10 sm:py-14">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--muted)]">
          {eyebrow}
        </p>
        <h1 className="mt-2 font-serif text-3xl tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 text-xs text-[var(--muted)]">Last updated {updated}</p>
        <p className="mt-6 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">{intro}</p>

        <div className="mt-10 grid gap-10 lg:grid-cols-[180px_1fr]">
          <nav aria-label="On this page" className="hidden lg:block lg:sticky lg:top-8 lg:self-start">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
              On this page
            </p>
            <ul className="space-y-1.5 border-l pl-3 text-[12px]">
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="max-w-2xl">{children}</div>
        </div>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-[11px] text-[var(--muted)]">
          <span>MarkVault — a private bookmark vault for X.</span>
          <nav aria-label="Legal" className="flex items-center gap-4">
            <Link href="/terms" className="transition-colors hover:text-[var(--foreground)]">
              Terms of Service
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-[var(--foreground)]">
              Privacy Policy
            </Link>
            <a
              href={`mailto:${LEGAL_CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1 transition-colors hover:text-[var(--foreground)]"
            >
              <Mail className="h-3 w-3" aria-hidden />
              Contact
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 border-b py-7 first:pt-0 last:border-b-0">
      <h2 className="text-[13px] font-semibold tracking-tight text-[var(--foreground)]">{title}</h2>
      <div
        className="mt-2.5 space-y-3 text-[13px] leading-relaxed text-[var(--muted)]
          [&_a]:text-[var(--brand)] [&_a]:underline [&_a]:underline-offset-2
          [&_li]:pl-0.5 [&_strong]:font-medium [&_strong]:text-[var(--foreground)]
          [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-4"
      >
        {children}
      </div>
    </section>
  );
}
