/**
 * Account-deletion request builder.
 *
 * The app has no transactional email provider, and adding one to send a single
 * kind of message would be a dependency, a DNS story and a deliverability
 * problem. So deletion works the way the privacy policy promises: the user sends
 * the request from their own mailbox, which also proves control of the address on
 * the account and leaves a copy in both inboxes.
 *
 * Everything the deletion runbook needs is prefilled — the account email and the
 * `auth.users.id` — because a request that arrives as "please delete my account"
 * from an address with three profiles is a support thread, not a deletion.
 *
 * Kept pure and dependency-free so it can be unit tested; the component only
 * renders what this returns.
 */

export interface DeletionRequestInput {
  /** The address on the account; also where the confirmation goes. */
  accountEmail: string;
  /** `auth.users.id` — the only unambiguous handle for the runbook. */
  userId: string;
  /** Support address, from `CONTACT_EMAIL`. */
  contactEmail: string;
  /** Public origin, so the request says where it came from. Optional in tests. */
  appUrl?: string;
  /** ISO timestamp of when the request was prepared. */
  requestedAt: string;
}

export interface DeletionRequest {
  subject: string;
  body: string;
  /** Ready-to-use `mailto:` URL, fully percent-encoded. */
  href: string;
}

export const MISSING_EMAIL = "(no address on file)";

export function buildDeletionRequest(input: DeletionRequestInput): DeletionRequest {
  const email = input.accountEmail.trim() || MISSING_EMAIL;
  const subject = `Account deletion request — ${email}`;

  const lines = [
    "Account deletion request",
    "",
    `Account email: ${email}`,
    `User id: ${input.userId}`,
    `Prepared: ${input.requestedAt.slice(0, 10)}`,
  ];

  if (input.appUrl) {
    lines.push(`Prepared at: ${input.appUrl.replace(/\/+$/, "")}/settings`);
  }

  lines.push(
    "",
    "Please delete this MarkVault account and everything in it: bookmarks, folders, tags,",
    "briefs, AI job history, archived media, and the stored X tokens.",
    "",
    "I understand this cannot be undone, and that billing records may be kept where tax",
    "law requires them.",
  );

  const body = lines.join("\n");
  const href = `mailto:${input.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return { subject, body, href };
}

/** Plain-text version of the request, for the "copy" fallback. */
export function deletionRequestText(request: DeletionRequest, contactEmail: string): string {
  return `To: ${contactEmail}\nSubject: ${request.subject}\n\n${request.body}`;
}
