import type { Metadata } from "next";
import { LEGAL_CONTACT_EMAIL, LEGAL_UPDATED, LegalPage, LegalSection } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "The terms that govern your use of MarkVault: your account, connected X accounts, Pro billing, your content, AI features, and liability.",
  alternates: { canonical: "/terms" },
};

const SECTIONS = [
  { id: "service", label: "The service" },
  { id: "account", label: "Your account" },
  { id: "x-accounts", label: "Connected X accounts" },
  { id: "billing", label: "Plans and billing" },
  { id: "content", label: "Your content" },
  { id: "acceptable-use", label: "Acceptable use" },
  { id: "ai", label: "AI features" },
  { id: "ip", label: "Our property" },
  { id: "availability", label: "Availability" },
  { id: "termination", label: "Suspension and termination" },
  { id: "disclaimers", label: "Disclaimers" },
  { id: "liability", label: "Limitation of liability" },
  { id: "changes", label: "Changes to these terms" },
  { id: "contact", label: "Governing law and contact" },
] as const;

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of Service"
      updated={LEGAL_UPDATED}
      intro="These terms are the agreement between you and MarkVault. They are written to be read: each section says what the product actually does, and what we expect from each other while you use it."
      sections={SECTIONS}
    >
      <LegalSection id="service" title="1. The service">
        <p>
          MarkVault reads the bookmarks of the X (Twitter) accounts you connect, stores a copy of
          them, and gives you tools to organize that copy: folders, tags, full-text search, AI
          triage, reading briefs, and exports. On the paid plan it also copies the images and video
          thumbnails attached to a bookmark into private storage so a save survives the original
          post being deleted.
        </p>
        <p>
          MarkVault is not affiliated with, endorsed by, or sponsored by X Corp. Your use of X
          remains governed by X&apos;s own terms.
        </p>
      </LegalSection>

      <LegalSection id="account" title="2. Your account">
        <p>
          You sign in with an email magic link, Google, or GitHub. You are responsible for keeping
          access to that email account or identity provider secure, and for everything done through
          your MarkVault account.
        </p>
        <p>
          You must be at least 13 years old (and old enough to consent to data processing where you
          live) to use MarkVault. One account is for one person; do not share credentials or resell
          access.
        </p>
      </LegalSection>

      <LegalSection id="x-accounts" title="3. Connected X accounts">
        <p>
          You connect an X account by authorizing MarkVault through X&apos;s OAuth flow. We request
          read-only access — your profile, your posts, and your bookmarks — plus the offline access
          needed to refresh the token later. We never ask for your X password, we cannot read your
          direct messages, and MarkVault has no ability to post, like, follow, or delete anything on
          your behalf.
        </p>
        <p>
          You may only connect accounts you own or are authorized to act for. If you connect your own
          X developer app instead of ours, your use of that app is also subject to your agreement
          with X. Disconnecting an account from{" "}
          <strong>the account switcher</strong> revokes our access and deletes the stored token
          immediately.
        </p>
      </LegalSection>

      <LegalSection id="billing" title="4. Plans, payment, and cancellation">
        <p>
          The Free plan allows one connected account and up to 100 stored bookmarks. Pro is{" "}
          <strong>$5 per month</strong> and removes those caps, adds AI triage and reading briefs, and
          archives media.
        </p>
        <ul>
          <li>
            Payment is handled by Stripe. Subscriptions renew automatically each month until
            cancelled, and card details never reach our servers.
          </li>
          <li>
            You can cancel at any time from <strong>Billing</strong> in the app. Access continues
            until the end of the period you already paid for, then the account returns to the Free
            plan and your data is kept.
          </li>
          <li>
            Prices may change. We will give at least 14 days&apos; notice before a change applies to
            your renewal, and you can cancel before it does.
          </li>
          <li>
            Fees are exclusive of taxes, which are added where required. Except where the law requires
            otherwise, payments are non-refundable and we do not refund partial periods.
          </li>
          <li>
            If a payment fails and stays unpaid, the account is downgraded to Free rather than deleted.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="content" title="5. Your content">
        <p>
          The folders, tags, notes, and exports you create are yours. The posts themselves remain the
          property of their authors and are subject to X&apos;s terms; MarkVault stores a copy so you
          can find and read what you saved.
        </p>
        <p>
          You grant us the limited licence needed to run the service: to store, copy, transmit, and
          process that content (including sending excerpts to an AI model when you ask for AI
          features), only on your behalf and only for as long as you keep it here. Exporting or
          deleting your data ends that licence for whatever is exported or deleted.
        </p>
      </LegalSection>

      <LegalSection id="acceptable-use" title="6. Acceptable use">
        <p>Do not use MarkVault to:</p>
        <ul>
          <li>break the law, infringe someone&apos;s rights, or violate X&apos;s terms;</li>
          <li>
            collect or archive other people&apos;s posts at scale for surveillance, harassment, or
            resale;
          </li>
          <li>
            republish copyrighted material you have no right to, or pass off archived content as your
            own;
          </li>
          <li>
            probe, scrape, overload, or reverse engineer the service, or work around plan caps and rate
            limits;
          </li>
          <li>upload malware, or use the service to attack anyone else&apos;s systems;</li>
          <li>resell the service or its output as a competing product.</li>
        </ul>
      </LegalSection>

      <LegalSection id="ai" title="7. AI features">
        <p>
          AI triage, briefs, and the assistant are assistive. They can be wrong: a bookmark may be
          filed in the wrong folder, tagged oddly, or summarized inaccurately, and a brief may miss
          what matters. Review anything you rely on, and treat output as a suggestion rather than
          professional advice.
        </p>
        <p>
          AI features are optional. You can turn them off in <strong>Settings</strong>, after which no
          bookmark content is sent to a model provider.
        </p>
      </LegalSection>

      <LegalSection id="ip" title="8. Our property">
        <p>
          The MarkVault name, interface, and source code are ours or our licensors&apos;. These terms
          grant you a personal, non-transferable right to use the service — not ownership of it. Do
          not copy the branding, or reuse the code except as its licence allows.
        </p>
      </LegalSection>

      <LegalSection id="availability" title="9. Availability and changes">
        <p>
          We work to keep MarkVault online, but it depends on services we do not control, including
          X&apos;s API, Supabase, Stripe, and Vercel. Features may change, be limited, or be removed,
          and we may set quotas to keep a $5 plan sustainable.
        </p>
        <p>
          If we discontinue the service, we will give reasonable notice and a way to export your
          bookmarks before access ends.
        </p>
      </LegalSection>

      <LegalSection id="termination" title="10. Suspension and termination">
        <p>
          You can stop using MarkVault at any time. To delete your account and everything in it,
          open <strong>Settings → Delete account</strong>, which prepares a request identifying your
          account, or email{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> yourself. We confirm
          receipt and complete the deletion within 30 days. Cancel an active Pro subscription first:
          deleting an account does not refund it.
        </p>
        <p>
          We may suspend or terminate an account that violates these terms, that we are legally
          required to remove, or that remains unpaid. Where it is reasonable, we will warn you first
          and give you a chance to export your data.
        </p>
      </LegalSection>

      <LegalSection id="disclaimers" title="11. Disclaimers">
        <p>
          MarkVault is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of
          any kind, express or implied, including fitness for a particular purpose,
          non-infringement, and uninterrupted or error-free operation.
        </p>
        <p>
          We do not guarantee that every bookmark is captured, that archived media is complete, or
          that content remains available on X. Keep your own exports of anything you cannot afford to
          lose.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="12. Limitation of liability">
        <p>
          To the maximum extent the law allows, we are not liable for indirect, incidental, special,
          or consequential damages, or for lost data, profits, or goodwill. Our total liability for
          any claim relating to the service is limited to the greater of the amount you paid us in the
          12 months before the claim, or $50.
        </p>
        <p>Nothing here limits liability that cannot be limited by law.</p>
      </LegalSection>

      <LegalSection id="changes" title="13. Changes to these terms">
        <p>
          We may update these terms as the service changes. The date at the top always shows the
          current version, and material changes are announced in the app or by email before they take
          effect. Continuing to use MarkVault after a change means you accept the updated terms.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="14. Governing law and contact">
        <p>
          These terms are governed by the laws of the Commonwealth of Virginia, United States,
          without regard to its conflict-of-law rules. Any dispute arising out of or relating to
          these terms or the service will be brought exclusively in the state or federal courts
          located in Fairfax County, Virginia, and you consent to their jurisdiction. If any
          provision is unenforceable, the rest stays in effect.
        </p>
        <p>
          Nothing in this section removes a protection you have under the mandatory consumer law of
          the country or state where you live, including any right to bring a claim in your local
          courts.
        </p>
        <p>
          Questions about these terms:{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. For how we handle your
          data, see the <a href="/privacy">Privacy Policy</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
