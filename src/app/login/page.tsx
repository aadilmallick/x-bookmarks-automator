import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { LoginForm } from "@/components/login-form";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = { title: "Sign in" };

const POINTS = [
  "Read-only access: bookmarks, profile, and posts.",
  "Tokens encrypted with AES-256-GCM, never exposed to the browser.",
  "Export everything as Markdown, JSON, or CSV at any time.",
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  // Only allow same-origin relative redirects.
  const requested = params.next ?? "/dashboard";
  const next = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/dashboard";

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <main className="flex flex-col px-6 py-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            MarkVault
          </Link>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="font-serif text-3xl tracking-tight">Sign in</h1>
          <p className="mt-2 mb-6 text-[13px] leading-relaxed text-[var(--muted)]">
            One account, every X bookmark you have ever saved.
          </p>
          <LoginForm next={next} />
        </div>
      </main>

      <aside className="hidden flex-col justify-center border-l bg-[var(--surface-alt)] px-12 py-16 lg:flex">
        <blockquote className="max-w-md">
          <p className="font-serif text-2xl leading-snug tracking-tight">
            “I saved 4,000 threads and could never find one again. Now the vault files them and the
            media is still there when the tweet isn&apos;t.”
          </p>
          <footer className="mt-4 text-xs text-[var(--muted)]">
            The problem MarkVault exists to solve
          </footer>
        </blockquote>

        <ul className="mt-10 max-w-md space-y-3 border-t pt-8">
          {POINTS.map((point) => (
            <li key={point} className="flex items-start gap-2 text-[13px] leading-relaxed">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden />
              <span className="text-[var(--muted)]">{point}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
