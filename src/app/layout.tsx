import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

/**
 * Root layout.
 *
 * The inline script applies the persisted theme before first paint so a
 * dark-mode user never sees a white flash. `suppressHydrationWarning` is
 * required because the script mutates <html> before React hydrates.
 */

export const metadata: Metadata = {
  title: {
    default: "MarkVault — your X bookmarks, finally usable",
    template: "%s · MarkVault",
  },
  description:
    "A private vault for X bookmarks across every account you own: AI triage, folders and tags, and media that survives deletion.",
  applicationName: "MarkVault",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c10" },
  ],
};

const THEME_SCRIPT = `(function(){try{var s=localStorage.getItem("markvault-theme");var d=s?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
