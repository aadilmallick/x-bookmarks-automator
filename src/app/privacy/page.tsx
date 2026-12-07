import type { Metadata } from "next";
import { LEGAL_CONTACT_EMAIL, LEGAL_UPDATED, LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What MarkVault collects, why it needs read-only access to your X account, which processors touch your data, how long it is kept, and how to delete it.",
  alternates: { canonical: "/privacy" },
};

const SECTIONS = [
  { id: "scope", label: "Scope" },
  { id: "account-data", label: "Account information" },
  { id: "x-data", label: "X account data" },
  { id: "media", label: "Archived media" },
  { id: "payment", label: "Payment data" },
  { id: "use", label: "How we use it" },
  { id: "ai", label: "AI processing" },
  { id: "cookies", label: "Cookies" },
  { id: "processors", label: "Who processes data" },
  { id: "retention", label: "Retention and deletion" },
  { id: "rights", label: "Your rights" },
  { id: "security", label: "Security" },
  { id: "international", label: "International transfers" },
  { id: "children", label: "Children" },
  { id: "changes", label: "Changes" },
  { id: "contact", label: "Contact" },
] as const;

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy Policy"
      updated={LEGAL_UPDATED}
      intro="MarkVault exists to hold a copy of something personal: the posts you chose to save. This page says exactly what we collect, why we need it, who else touches it, and how to get rid of it. We do not sell data, and there are no advertising or analytics trackers in the app."
      sections={SECTIONS}
    >
      <LegalSection id="scope" title="1. Scope">
        <p>
          This policy covers the MarkVault web app at this domain and the bookmark data it stores on
          your behalf. It does not cover x.com itself, which has its own privacy policy.
        </p>
      </LegalSection>

      <LegalSection id="account-data" title="2. Account information">
        <p>
          You sign in with an email magic link, Google, or GitHub, through Supabase Auth. We store the
          email address, a display name and avatar if your identity provider shares them, and an
          internal user id. There is no password: we never hold one, and magic-link sessions are
          carried in a secure cookie.
        </p>
      </LegalSection>

      <LegalSection id="x-data" title="3. X account data">
        <p>
          When you connect an X account you authorize read-only access through X&apos;s OAuth flow.
          With that access we collect:
        </p>
        <ul>
          <li>
            <strong>Profile</strong>: your X user id, username, display name, and avatar URL, so the
            app can label which account a save came from.
          </li>
          <li>
            <strong>Bookmarks</strong>: the post text, author handle and name, creation time, links,
            media references, and language, for every post you have saved.
          </li>
          <li>
            <strong>OAuth tokens</strong>: access and refresh tokens, needed to sync again later.
          </li>
        </ul>
        <p>
          We do not request, receive, or store your X password, your direct messages, or your
          followers, and the tokens we hold cannot post, like, follow, or delete anything on X.
        </p>
      </LegalSection>

      <LegalSection id="media" title="4. Archived media">
        <p>
          On the Pro plan, images and video thumbnails attached to your bookmarks are downloaded and
          stored in a private bucket, so a save survives the post being deleted. They live under a
          path scoped to your user id and are served through short-lived signed URLs to your session
          only.
        </p>
      </LegalSection>

      <LegalSection id="payment" title="5. Payment data">
        <p>
          Subscriptions are processed by Stripe. Your card details go directly to Stripe and never
          reach our servers. We store only a Stripe customer id, the subscription status, the tier, and
          the current period end, so the app knows whether Pro features are unlocked. Stripe keeps its
          own billing records under its privacy policy.
        </p>
      </LegalSection>

      <LegalSection id="use" title="6. How we use your data">
        <ul>
          <li>
            <strong>Deliver the service</strong>: sync your bookmarks, store them, and show them back to
            you with folders, tags, search, and exports.
          </li>
          <li>
            <strong>Run the features you turn on</strong>: AI triage, reading briefs, and the assistant
            only see bookmark text when you ask for them.
          </li>
          <li>
            <strong>Bill you</strong>: manage your subscription and plan limits through Stripe.
          </li>
          <li>
            <strong>Keep it secure</strong>: detect abuse, enforce plan caps and rate limits, and
            investigate failures.
          </li>
          <li>
            <strong>Support you</strong>: answer the email you send us, using the minimum data needed.
          </li>
        </ul>
        <p>
          We do not use your bookmarks to build advertising profiles, and we do not sell or rent
          personal data.
        </p>
      </LegalSection>

      <LegalSection id="ai" title="7. AI processing">
        <p>
          AI features run through Vercel&apos;s AI Gateway using our own account. When a job runs, only
          the fields needed to file or summarize a bookmark are sent: an id, the author handle, up to
          700 characters of post text, and up to five links. Emails, phone numbers, and anything that
          looks like a credential or a secret query parameter are stripped before the request leaves
          our server.
        </p>
        <p>
          We do not use your content to train models, and the gateway is configured for one-off
          inference. You can switch AI off in <strong>Settings</strong>, after which no bookmark content
          is sent to a model provider.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="8. Cookies and local storage">
        <ul>
          <li>
            <strong>Session cookies</strong>: set by Supabase Auth to keep you signed in. HTTP-only,
            SameSite=Lax, and Secure in production.
          </li>
          <li>
            <strong>OAuth state cookie</strong>: encrypted, expires after 10 minutes, and holds the
            nonce and PKCE verifier for the X connection flow.
          </li>
          <li>
            <strong>Local storage</strong>: one key remembering whether you chose the light or dark
            theme.
          </li>
        </ul>
        <p>
          There are no advertising cookies and no third-party analytics scripts. The app does not track
          you across other sites.
        </p>
      </LegalSection>

      <LegalSection id="processors" title="9. Who processes data">
        <p>We use a small number of providers, each for one job:</p>
        <ul>
          <li>
            <strong>Supabase</strong> — Postgres database, authentication, and the private media bucket,
            hosted in the United States (Oregon).
          </li>
          <li>
            <strong>Vercel</strong> — application hosting and the AI Gateway.
          </li>
          <li>
            <strong>Stripe</strong> — subscription billing and invoices.
          </li>
          <li>
            <strong>X</strong> — the source of your bookmarks, and the recipient of the sync requests we
            make with your token.
          </li>
        </ul>
        <p>
          We may also disclose data if the law requires it, or to investigate abuse. If MarkVault is
          ever transferred to another operator, your data would move with it under this same policy.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="10. Retention and deletion">
        <ul>
          <li>
            <strong>Connected accounts</strong>: bookmarks are kept for as long as the connection
            exists. Disconnecting an account revokes our access at X and deletes the stored token
            immediately; the bookmarks it brought in stay until you delete them, so a re-connect does
            not lose your folders and tags.
          </li>
          <li>
            <strong>Bookmarks and media</strong>: deleted when you delete them, when you delete your
            account, or when they fall outside your plan limits.
          </li>
          <li>
            <strong>Account deletion</strong>: <strong>Settings → Delete account</strong> prepares a
            request that identifies your account, which you send from your own mailbox; you can also
            email{" "}
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> directly. We remove
            your account, bookmarks, media, and tokens within 30 days of the request. Backups roll
            off within another 30 days.
          </li>
          <li>
            <strong>Billing records</strong>: kept by Stripe as long as tax and accounting law
            requires.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="rights" title="11. Your rights">
        <p>
          You can see everything the app holds by using it, and export it at any time as Markdown,
          JSON, or CSV. Depending on where you live (for example under the GDPR or CCPA), you also have
          the right to ask for a copy, correction, restriction, or deletion of your data, and to object
          to processing.
        </p>
        <p>
          To exercise any of these, email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> from the address on your
          account. We answer within 30 days, and we will not charge you or degrade your service for
          asking.
        </p>
      </LegalSection>

      <LegalSection id="security" title="12. Security">
        <p>
          X tokens are encrypted with AES-256-GCM before they are written to the database, and the key
          lives only in server-side environment variables. Those tokens sit in a table that the browser
          has no read access to. Every table enforces row-level security so one account cannot read
          another&apos;s rows, traffic is served over TLS, and the service-role credentials stay on the
          server.
        </p>
        <p>
          No system is perfectly secure. If you believe an account has been compromised, disconnect the
          X account and email us so we can revoke access and investigate.
        </p>
      </LegalSection>

      <LegalSection id="international" title="13. International transfers">
        <p>
          MarkVault&apos;s providers process data in the United States. If you use the app from
          elsewhere, your data is transferred there, under the standard contractual protections those
          providers offer.
        </p>
      </LegalSection>

      <LegalSection id="children" title="14. Children">
        <p>
          MarkVault is not for children. You must be at least 13 (the minimum age for an X account) and
          old enough to consent to data processing where you live. If we learn an account belongs to a
          child below that age, we delete it.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="15. Changes to this policy">
        <p>
          If what we collect or who processes it changes, this page changes with it. The date at the
          top shows the current version, and material changes are announced in the app or by email
          before they take effect.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="16. Contact">
        <p>
          Privacy questions and data requests:{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. See also the{" "}
          <a href="/terms">Terms of Service</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
