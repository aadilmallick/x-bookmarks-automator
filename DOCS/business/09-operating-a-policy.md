# 09 · Operating the Policy

A policy is a factual claim about a system, published under a date, enforced by an
agency that does not need a statute to act on a false statement. This file is the
maintenance routine: how to keep the claim true, how to answer a request, and what to
do in the first hour of an incident.

---

## 1. The core rule: policy is derived from code

Every factual sentence in `/privacy` and `/terms` should be traceable to a file, a
vendor setting, or an environment variable. When the code changes and the sentence
does not, you have a misstatement — the exact thing FTC §5 calls deceptive.

### The claim register

Keep a table like this in the repo and update it when either side changes.

| Claim in the policy | Evidence in the code | What would break it |
| --- | --- | --- |
| "Tokens are encrypted with AES-256-GCM" | `src/lib/crypto.ts` | Switching to a KDF-wrapped key without updating the sentence |
| "Those tokens sit in a table the browser cannot read" | `x_connection_secrets` with RLS + revoked grants (`0001_init.sql`) | Adding a policy or grant to that table |
| "One account cannot read another's rows" | RLS policies on every table | A new table without RLS |
| "We never receive your password or DMs" | OAuth scopes in `src/lib/x-oauth.ts` | Requesting a write or DM scope |
| "Only fields needed for filing are sent to the model" | `src/lib/ai/prompt.ts` (id, author, ≤700 chars, ≤5 links) | Adding the full record "for better results" |
| "Emails, phone numbers, credentials are stripped first" | `src/lib/ai/redact.ts` | Removing a redaction pattern |
| "You can switch AI off; no content is sent afterwards" | `profiles.ai_enabled`, 403 on AI routes | A route that forgets the flag |
| "Media is stored privately and served by signed URLs" | `src/lib/media.ts`, `GET /api/media/url` prefix check | Making the bucket public |
| "Disconnecting deletes the stored token immediately" | `DELETE /api/x/connections/:id` | Deleting the row but not the secret |
| "Deleted within 30 days" | Request built by `src/lib/deletion.ts` from Settings; erase is the manual runbook in §4 | Promising 7 days, or shipping self-serve erase without an audit row |
| "AI job rows are kept 30 days" | `AI_JOB_RETENTION_DAYS` | Changing the env without changing the policy |
| "We do not sell data" | Nothing in the code shares data for money | Adding an ad pixel or a data broker |
| "No third-party analytics" | No analytics dependency in `package.json` | Adding one |

Two habits fall out of this table:

1. **Write the claim after the mechanism.** Copying a sentence from another company's
   policy is how you acquire obligations you never implemented.
2. **A new vendor is a policy change.** Every processor appears somewhere in the
   policy; adding one without updating it is an undisclosed transfer.

---

## 2. Versioning and change management

| Practice | Why |
| --- | --- |
| Visible "last updated" date | Reviewers and users look for it; it is the anchor for everything else |
| Public version history (`/legal/changelog` or a git-tagged copy) | A dispute needs the version in force on a date |
| Semantic version in the document footer | "v1.4 — added AI processing" is auditable |
| Change log entry in plain language | The single best signal of good faith to a regulator |
| Notice before material changes | For price, data use, or sharing changes: email, not just a banner |
| Affirmative consent for the worst changes | If you start selling data (don't), silence is not consent |
| Store acceptance with the version | Terms you cannot prove were accepted are hard to enforce ([02](./02-contract-mechanics.md) §2) |

Suggested cadence: **quarterly** full review; **on any release** that touches data
collection, vendors, retention, or AI; **immediately** for a security incident that
changes what you must disclose.

---

## 3. The DSAR runbook

Any request to know, copy, correct, or delete. Timelines: VCDPA 45 days (+45 with
notice); GDPR one month (+2).

```
Day 0  Receive the email.
       · Log it: date, channel, requester, type of request.
       · Acknowledge in one business day (this is not required, but it stops the clock
         from feeling adversarial and gives you their cooperation if you need to verify).

Day 0-3 Verify identity.
       · Match the From: address against the account on file.
       · For deletion of an account with paid history, consider confirming via the
         billing email as well.
       · Do not ask for a government id for a $5 bookmark app; proportionality matters.

Day 1-10 Satisfy the request.
       Access/copy   → export (Markdown/JSON/CSV) from the app, or generate one.
       Correction    → let them edit, or apply it with a recorded change.
       Deletion      → run the deletion sequence (§4), then verify with a query.
       Opt-out of sale/ads/profiling → respond that none occur, and why (no ad tech,
                        no data sale) — do not invent a process for a non-event.

Day 10-30 Confirm in writing: what was done, when, and what was retained and why
       (invoices, legal obligations, backups with their roll-off window).

Day 45/30 Store the record.
        · The record is your defence. Keep it for at least three years.
```

Two refusal cases that must be handled properly:

- **A legal retention obligation** (e.g. an invoice): delete everything else, explain
  the exception, and offer the internal appeal route the VCDPA requires
  (§59.1-577(C)).
- **A request about someone else's data**: an archived post's author is not your user.
  Their remedy is against X, or a takedown notice to you; handle it as a copyright or
  content complaint, not a DSAR.

---

## 4. The deletion sequence (until it is self-serve)

**Settings → Delete account** prepares the request: `src/lib/deletion.ts` builds a
`mailto:` carrying the account email and `auth.users.id`, which the user sends from
their own mailbox. The human half of this runbook starts when that mail arrives — find
the account from the user id in the body, confirm to the sender, then run the
sequence below.

Order matters, because a foreign key or a storage prefix will otherwise survive the
request.

1. Look up the user id.
2. Delete **storage objects** under the `${user_id}/` prefix (media bucket).
3. Delete rows in dependency order — or rely on `on delete cascade` where the schema
   declares it: `bookmark_tags`, `briefs`, `ai_jobs`, `bookmarks`, `tags`, `folders`,
   `x_connection_secrets`, `x_connections`, `profiles`, then the auth user.
4. Revoke X access first if the account is being closed while connected.
5. Verify: a query returning zero rows for each table, and a storage list returning
   zero objects.
6. Confirm to the user, and record the completion time.
7. Note the backup caveat honestly: backups roll off within ~30 days.

When this becomes a route handler, it should write an audit row, be idempotent, and be
covered by a test that asserts zero rows afterwards — the same standard as the rest of
the codebase (`DOCS/codebase/testing.md`).

---

## 5. Vendor management

| Step | Detail |
| --- | --- |
| Before adding a vendor | What data, which fields, which region, what retention, does it train on data? |
| Contract | The vendor's DPA by acceptance is usually enough for a small operator; keep a copy and the date |
| Disclose | Add the vendor to the policy's processor list *before* go-live |
| Record | One row in the vendor register: name, purpose, data categories, region, DPA date, deletion path |
| Review | Quarterly: is it still needed? Has its sub-processor list changed? |
| Remove | When a vendor leaves, confirm deletion in writing and update the policy |

Red flags when reading a vendor's terms:

- The DPA is only available on an enterprise plan, but the free tier processes the
  same data.
- No deletion commitment, or deletion only "on request" with no timeline.
- Data-use rights for "improving the service" that include training.
- Sub-processors changeable without notice.
- Governing law and venue in a jurisdiction you will never litigate in.

---

## 6. Incident response: the first 72 hours

| Hour | Action | Owner |
| --- | --- | --- |
| 0 | Detect and contain. Rotate the leaked credential first, diagnose second | Engineering |
| 0–1 | Declare an incident, open a single written timeline, stop speculating in public | Founder |
| 1–4 | Scope it: which data, which users, how many, still exposed? Preserve logs | Engineering |
| 4–12 | Determine notification obligations (§7). Call counsel if personal data of EU residents or a large US population is involved | Founder + counsel |
| 12–48 | Draft notices: what happened, what data, what we did, what the user should do | Founder |
| 24–72 | Notify: GDPR authority within 72 hours if in scope; state AGs and residents per statute; processors per your DPA | Founder |
| 72+ | Remediate the cause, write the post-mortem, update the policy if a claim changed, tell customers what changed | Engineering |

What to say in a breach notice: plain language, the categories of data, the dates, the
likely consequences, the measures taken, the contact point, and specific protective
steps. What not to say: "no evidence of misuse" as a way of avoiding the obligation,
or a vague statement that understates scope.

Virginia's breach statute (§ 18.2-186.6) requires notice "without unreasonable delay"
to affected residents, and to the AG when more than 1,000 residents are affected.
Encrypted data (properly encrypted, key not compromised) is generally excluded — which
is exactly why the token vault matters: a database dump without the key is not a
reportable breach of those tokens.

---

## 7. When to hire a lawyer, and what it costs

| Trigger | What to buy | Rough cost |
| --- | --- | --- |
| First paying customer | 60–90 minute review of terms + privacy policy + checkout flow | A few hundred dollars |
| Forming an entity properly | Operating agreement review, IP assignment | A few hundred |
| Enterprise customer | DPA + security addendum negotiation | $1–3k per round |
| GDPR/UK in scope | Representative, SCCs, Art. 30 record review | Setup + annual fee |
| Funding round | Corporate cleanup, IP chain, rep & warranty review | $5k–$25k+ (usually counsel for the investor) |
| A regulator's letter | Immediately, before you reply | Hourly; do not answer alone |
| A lawsuit or takedown campaign | Immediately | Hourly; insurance may cover defence |

How to make an hour of a lawyer's time worth it: send the documents in advance, with a
one-page summary of what you do (data collected, vendors, jurisdictions, revenue
model), and a list of specific questions. The questions in
[02](./02-contract-mechanics.md) §12 and [03](./03-terms-of-service-playbook.md) §5 are
that list.

---

## 8. Maturity ladder

| Stage | What must exist |
| --- | --- |
| **Prototype** | Nothing. Do not process other people's tokens for strangers |
| **First users (this app's stage)** | Entity, terms, privacy policy, contact address, encrypted tokens, retention numbers that match the code, cyber/E&O quotes |
| **First revenue** | Cancellation flow as easy as sign-up, refund policy at checkout, sales tax decision, insurance in force, version history of policies, DSAR runbook |
| **Growth** | Self-serve deletion and export, audit log of admin actions, quarterly review ritual, vendor register, incident runbook rehearsed once |
| **Entering the EU** | Representative, SCCs, Art. 30 record, consent for anything non-essential, 72-hour process |
| **Selling to businesses** | DPA, security questionnaire answers, sub-processor page, maybe SOC 2 (a real project: 6–12 months) |
| **Acquisition** | Clean IP chain, assignable contracts, documented privacy posture, no orphan data |

---

## 9. Quarterly review checklist

Ten minutes, four times a year, prevents most of the expensive problems.

- [ ] Read `/privacy` and `/terms` against the claim register (§1). Any drift?
- [ ] Did any vendor, data field, model provider, or retention number change?
- [ ] Does every processor in the code appear in the policy?
- [ ] Does the contact address still work? Send a test email to it.
- [ ] Are there unanswered DSARs, and is the log complete?
- [ ] Did any incident happen that requires a policy or process change?
- [ ] Is the terms version history still being maintained?
- [ ] Is the insurance still in force, and do the limits still make sense?
- [ ] Has the app description on every platform drifted from the product?
- [ ] Any new jurisdiction in the traffic mix that changes the analysis?

---

## 10. What good looks like

Three sentences that a reviewer, a customer, and a regulator can all verify:

1. **"We read your bookmarks, and nothing else."** (Scopes, verifiable in the console.)
2. **"Nobody else can read them, including us."** (RLS, encryption, verifiable in the
   schema.)
3. **"Ask us to delete them and they are gone in 30 days."** (A runbook, verifiable by
   doing it.)

The rest of both documents is detail hanging off those three. If a future feature makes
one of them false, the feature is not the only thing that has to change.

Next: [10-case-law.md](./10-case-law.md).
