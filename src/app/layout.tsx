import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StructuredData } from "@/components/structured-data";
import { ToastProvider } from "@/components/ui/toast";
import {
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  organizationSchema,
  siteUrl,
  structuredDataGraph,
  websiteSchema,
} from "@/lib/seo";

/**
 * Root layout.
 *
 * The inline script applies the persisted theme before first paint so a
 * dark-mode user never sees a white flash. `suppressHydrationWarning` is
 * required because the script mutates <html> before React hydrates.
 *
 * Metadata lives here so every route inherits it: title template, description,
 * Open Graph, the `Organization` + `WebSite` graph, and the crawl directives.
 * Canonicals are *not* set here — a page that forgot to override one would claim
 * to be the homepage — so each public route declares its own.
 */

const HOME_TITLE = `${SITE_NAME} — your X bookmarks, finally usable`;

export const metadata: Metadata = {
  // Makes every relative URL below absolute: canonical, og:url, og:image.
  metadataBase: new URL(siteUrl()),
  title: {
    default: HOME_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: siteUrl() }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "productivity",
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    url: "/",
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    // `images` is intentionally absent: `app/opengraph-image.tsx` is picked up by
    // the file convention and appended automatically, with the right dimensions.
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    // X falls back to og:image when twitter:image is absent, which is why there is
    // no second generated card at the root.
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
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
        {/* Site-wide identity: every page references these two nodes by @id. */}
        <StructuredData graph={structuredDataGraph(organizationSchema(), websiteSchema())} />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
