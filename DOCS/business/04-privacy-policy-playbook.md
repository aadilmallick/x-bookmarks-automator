# 04 · Privacy Policy Playbook

A privacy policy is not a contract and not marketing. It is a **notice**: a factual
account of a data-processing system, published so people can make a decision about
using it. The whole failure mode is publishing a notice that does not match the
system.

---

## 1. What the policy is actually for

| Function | Legal basis | Failure if wrong |
| --- | --- | --- |
| **Transparency** — tell people what happens to their data | GDPR Arts. 12–14; VCDPA §59.1-578(A)(1); FTC §5 deception if untrue | Enforcement; the FTC treats a false policy as a deceptive practice |
| **Establish a lawful basis** — say *why* you may process | GDPR Art. 6 (contract, legitimate interests, consent…) | Processing without a basis is unlawful even if disclosed |
| **Route rights** — how to access, delete, opt out | GDPR Arts. 15–22; VCDPA §59.1-577 | Rights you cannot operationalise are rights you will breach |
| **Enable processor relationships** — disclose who else sees data | VCDPA §59.1-579; GDPR Art. 28 | A vendor you did not disclose is an unaccounted transfer |
| **Satisfy platforms** | X developer terms, Stripe, Google OAuth verification | App rejected; API access revoked |

---

## 2. The universal skeleton

Most policies, in every jurisdiction, contain these blocks. If one is missing, some
regulator or reviewer will ask for it.

1. **Scope and identity** — who is responsible, what the policy covers, effective
   date.
2. **What we collect** — categorised, concrete, with examples.
3. **Why we collect it** — mapped to purposes, per category.
4. **Legal bases** (EU/UK only) — contract, legitimate interests, consent, legal
   obligation.
5. **How we collect it** — directly, automatically, or from a third party (e.g. the
   X API).
6. **Cookies and similar technologies** — categories, purpose, control.
7. **Who we share it with** — processors by category and (ideally) by name.
8. **International transfers** — where data goes and the mechanism.
9. **Retention** — how long, or the criteria that determine it.
10. **Security** — measures described honestly, at a level that is true.
11. **Your rights and choices** — list, how to exercise, timelines, no retaliation.
12. **Children** — minimum age, what you do if you learn of a child account.
13. **Changes** — how notice is given.
14. **Contact** — a real address and, where required, a representative.

---

## 3. Writing the "what we collect" section

The mistake is copying a generic list ("name, email, browsing behaviour, cookies")
that has nothing to do with the product. The correct method is to derive it from the
schema.

### Derive it from the data model

For MarkVault, walk the tables and ask "whose data is this, and how did it get here".

| Source | Category | Concrete fields | Policy section |
| --- | --- | --- | --- |
| Supabase Auth | Account | email, provider identity, avatar URL, internal user id | §2 |
| X API (profile) | Third-party account | X user id, username, display name, avatar | §3 |
| X API (bookmarks) | Content | post text, author, timestamp, links, media references, language | §3 |
| Media archival | Content (binary) | downloaded images / video thumbnails | §4 |
| Stripe | Billing | customer id, subscription status, period end (never card data) | §5 |
| AI Gateway | Derived | the redacted prompt payload | §7 |
| Application logs | Operational | request metadata, errors | (should be added — see gap below) |

Two rules that keep this honest:

- **Name fields, not vibes.** "We collect your bookmarks" is weaker than "the post
  text, author handle, timestamp, links, and media references of every post you
  saved".
- **Say what you do *not* collect.** "We do not receive your X password, your direct
  messages, or your followers" is the single most reassuring sentence in the
  document, and it is verifiable against the scopes you requested.

> **Gap in MarkVault's current policy:** it does not describe application logs
> (request paths, error messages, IP addresses as seen by Vercel/Supabase). Every
> host logs something. Add a short "operational logs" paragraph — provider, purpose
> (security and debugging), retention — before the next significant update.

---

## 4. Purpose limitation and minimisation

VCDPA §59.1-578(A)(1)–(2) and GDPR Art. 5(1)(b)–(c) say the same two things:

- Collect only what is **adequate, relevant, and reasonably necessary** for a
  disclosed purpose.
- Do not use it for an incompatible purpose without consent.

This is a **design** duty that happens to be documented. The test a regulator applies
is simple: for each field, why is it here? If the answer is "the API returned it",
that is not an answer.

| Field | Why MarkVault holds it | Justified? |
| --- | --- | --- |
| Bookmark text | The product is a searchable archive | Yes — core purpose |
| Author handle | Attribution; the card shows who wrote it | Yes |
| Media URL + archived bytes | Survive deletion (the advertised feature) | Yes, and disclosed |
| Language | Search and summarisation quality | Marginal |
| X user id | Deduplicate across accounts | Yes |
| Followers, DMs, email of the tweet author | — | Not collected; the scopes do not allow it |
| Precise geolocation | — | Never collected; VCDPA forbids selling it anyway |

Answering this table for a new field is exactly what a **data protection assessment**
(VCDPA §59.1-580) is for. You keep the assessment; you do not file it. Write one when
you add a sensitive feature (profiling, sensitive data, a new processor).

---

## 5. Platform data special cases

Apps that read from another platform inherit a second rulebook.

| Platform | Requirement that shapes the policy and the product | MarkVault status |
| --- | --- | --- |
| **X** | Developer agreement: disclose what you access, do not sell or redistribute X data, respect user deletion, provide a way to revoke | Read-only scopes; disconnect revokes; policy §3–§4. **Deletion propagation** from X is not implemented — a real gap if a user deletes a tweet and expects the archive to drop it (see [08](./08-platform-requirements.md) §2) |
| **Google (OAuth)** | If you request Gmail/Drive scopes, you need verification plus a Limited Use disclosure; basic profile scopes are lighter | Profile/email only |
| **GitHub** | Developer terms on user data; delete on request | Profile/email only |
| **Stripe** | Restricted-data rules (no storing card numbers), disclosure of refund policy, accurate business description | Card data never touches the server |

The lesson: **scopes are policy claims.** Requesting `offline.access` means you keep
a refresh token, which means you must disclose retention and revocation. Requesting
less is both safer and easier to describe.

---

## 6. Sharing, processors, and the words that get you in trouble

| Word | Legal meaning | Use it only if |
| --- | --- | --- |
| **Processor / service provider** | A vendor that processes data on your documented instructions | You have a contract with the flow-down terms (VCDPA §59.1-579) |
| **Third party** | Anyone else | Genuinely outside your instruction set |
| **Sale** | VCDPA: exchange of personal data for **monetary consideration** to a third party, with exclusions; CCPA: broader, includes "sharing" for cross-context behavioural advertising | You have never taken money for data — then say "we do not sell" and mean it |
| **Share** | CCPA term of art (cross-context behavioural advertising); colloquially "disclose" | Be explicit: "we do not share data for advertising" |
| **Affiliate** | Related company | You have one |
| **Sub-processor** | A vendor's vendor (Supabase's cloud, Stripe's banks) | Disclose the category, and flow down the obligations |

The trap: saying "we never share your data with third parties" while using four
vendors. Legally, a processor is not a "share" in the VCDPA sense — but an ordinary
reader hears "nobody else sees it", and under FTC §5 what an ordinary reader
understands is what counts. Write "we do not sell your data, and we do not share it
for advertising; these service providers process it for us" and list them.

For each vendor, ask three questions:

1. Do we have a written agreement with the required terms? (Most DPAs are public and
   signed by acceptance.)
2. Where does it process, and under what transfer mechanism?
3. What is the deletion path if a user exercises erasure?

---

## 7. AI-specific disclosures

This is the area where policies written before 2023 are now wrong. A policy that
says "we do not share your data" while sending post text to a model provider through
a gateway is a misstatement.

Disclose, at minimum:

- **That you use AI**, for what purposes, and which features trigger it.
- **What is sent**: the fields, not the whole record. MarkVault sends id, author
  handle, ≤700 characters of text, and up to five links
  (`src/lib/ai/prompt.ts`).
- **Who receives it**: the gateway and, at the category level, the model providers
  behind it.
- **What is removed first**: redaction of emails, phone numbers, credentials, and
  secret query parameters (`src/lib/ai/redact.ts`).
- **Whether it trains models**: say no if the contract says no. "We do not use your
  content to train models" is a claim about your vendor agreements, so verify it.
- **How to turn it off**: MarkVault's `profiles.ai_enabled` switch, enforced
  server-side with a 403 on every AI route.
- **Retention by the provider**: if you cannot confirm zero retention, do not claim
  it.

Regulatory direction of travel matters here: the EU AI Act imposes transparency
duties on general-purpose and certain downstream systems, and several state laws now
require disclosure of automated decision-making. None of them binds MarkVault today;
all of them reward having a written description of the pipeline.

---

## 8. Retention: the section everyone fudges

" We keep your data as long as necessary" is legally insufficient under GDPR
Art. 13(2)(a) (you must state the period *or the criteria*). Write a table.

| Data | Retention | Why |
| --- | --- | --- |
| Account record | Until deletion + 30 days | Service provision, then grace |
| Bookmarks | While the connection exists, and after disconnect until the user deletes them | Keeps folders/tags on reconnect |
| Media objects | Same as bookmarks | Same |
| OAuth tokens | Until disconnect, immediately deleted on revoke | No reason to keep |
| AI job rows and undo records | 30 days (`AI_JOB_RETENTION_DAYS`) | Undo window |
| Chat rate-limit rows | Rolling window, purged | Cost control only |
| Billing records | As tax law requires (typically 7 years) | Legal obligation |
| Backups | Roll off within ~30 days after deletion | Disaster recovery |

Two truths to state plainly, because reviewers test them:

- **Backups lag.** A deletion from production is not a deletion from last night's
  backup. Say so, with a bound.
- **Legal holds override.** If a subpoena or a dispute preservation obligation
  applies, deletion pauses for that data. Say so.

---

## 9. Deletion: the operational promise

The policy can only promise what the code can do in the stated window.

MarkVault today: **Settings → Delete account** builds a prefilled `mailto:` request
(`src/lib/deletion.ts`) naming the account email and the `auth.users.id`, so the
request cannot arrive unattributable and the user sends it from the address on the
account. The erase itself is still done by a human, promised within 30 days. That is
honest for a small operator, and it remains the weakest link in the document because:

- It depends on a human noticing and acting.
- There is no self-serve erasure and no audit row, so a GDPR/VCDPA request has no
  record until someone writes one.
- Child rows (`bookmark_tags`, `briefs`, `ai_jobs`, storage objects) must all be
  handled; a missed foreign key leaves an orphan, and a missed storage prefix leaves
  a file.

The engineering checklist for the promise, whenever it becomes self-serve:

1. Delete in dependency order, or rely on `on delete cascade` where declared.
2. Delete storage objects by prefix `${user_id}/` before the row.
3. Write an audit row with the request time and completion time.
4. Send a confirmation, and keep it (that record is your defence).
5. Verify with a query that finds zero remaining rows for that id.

---

## 10. Rights: what each one requires you to build

| Right | GDPR | VCDPA | Implementation burden |
| --- | --- | --- | --- |
| Know / confirm | Art. 15 | §59.1-577(A)(1) | A page or an email template listing categories |
| Access / copy | Art. 15 | §59.1-577(A)(4) | Export (MarkVault has Markdown/JSON/CSV) |
| Correct | Art. 16 | §59.1-577(A)(2) | Editable profile and bookmark fields |
| Delete | Art. 17 | §59.1-577(A)(3) | Deletion runbook |
| Portability | Art. 20 | §59.1-577(A)(4) | Machine-readable export (JSON) |
| Opt out of sale / targeted ads / profiling | Arts. 21–22 | §59.1-577(A)(5) | Not applicable — none of the three occur |
| Non-discrimination | Art. 7(3)-adjacent | §59.1-577(A)(6) | Do not degrade service for asking |
| Consent withdrawal | Art. 7(3) | §59.1-578 (sensitive data) | The AI toggle is the closest analogue |

Timelines: VCDPA 45 days, extendable once by 45 with notice before the first period
expires. GDPR one month, extendable by two. **Both clocks start at receipt**, so the
runbook needs a mailbox someone actually reads, with a rule to acknowledge in one
business day.

---

## 11. Security claims: say less, verify more

Every policy has a security paragraph, and it is the paragraph most likely to be
quoted back at you in litigation ("you told users tokens were encrypted").

| Claim type | Safe form | Risky form |
| --- | --- | --- |
| Encryption of secrets | "OAuth tokens are encrypted with AES-256-GCM before storage" | "Military-grade encryption" |
| Access control | "Row-level security restricts each account to its own rows" | "Unhackable" / "bank-level security" |
| Transport | "All traffic is served over TLS" | "End-to-end encrypted" (false for a web app) |
| Audits | "" (nothing) unless you have one | "Independently audited" without a report |
| Certifications | Name the certificate + date | "SOC 2 compliant" when you have a self-assessment |

MarkVault's claims map to real code: `src/lib/crypto.ts` (AES-GCM),
`0001_init.sql` (RLS), `x_connection_secrets` with revoked grants. That is the right
way round — write the claim from the mechanism, not the mechanism from the claim.

---

## 12. Children's data

| Rule | Threshold | Consequence |
| --- | --- | --- |
| **COPPA** (US) | Under 13 | Verifiable parental consent before collecting; strict liability on operators |
| **GDPR Art. 8** | Under 16 (13–16 varies by member state) | Parental consent for information-society services |
| **VCDPA** | "Known child" data is sensitive | Consent required; COPPA governs if applicable |
| **App stores** | Age rating, sometimes a kids category | Platform removal |

For MarkVault: X requires 13+, so terms require 13+, and the policy says a child
account is deleted. That is coherent. The one thing to avoid is a marketing pitch
("for students, for teens") that contradicts the age gate — marketing drives the
regulator's view of your intended audience.

---

## 13. Cookies and consent

| Jurisdiction | Rule | What it means for a minimal app |
| --- | --- | --- |
| **EU/UK (ePrivacy + GDPR)** | Non-essential cookies need prior consent; essential ones (session, CSRF) do not | MarkVault sets a session cookie and a 10-minute encrypted OAuth-state cookie — both strictly necessary, so no banner is required |
| **US state laws** | Notice + opt-out for sale/sharing/targeted ads; some require honouring Global Privacy Control | Not applicable while none of those occur |
| **Anything advertising** | Consent + consent management platform | Do not add an ad pixel without a consent story |

A banner is not a compliance strategy; it is a symptom. If you only set essential
cookies, say so in the policy and skip the banner ([08](./08-platform-requirements.md)
§3 has the reviewer's checklist).

---

## 14. Breach notification

| Regime | Clock | To whom |
| --- | --- | --- |
| GDPR Arts. 33–34 | 72 hours | Supervisory authority; individuals if high risk |
| Virginia (§ 18.2-186.6) | "Without unreasonable delay" | Affected Virginia residents + AG if >1,000 |
| Other states | Varies (30–60 days typical) | Residents, AGs, credit bureaus if large |
| Contractual | Whatever the DPA says (often 24–48h to notify the customer) | Your customers |
| Card networks | Per Stripe's agreement | Processor/acquirer |

You cannot meet 72 hours without a written plan: who declares an incident, who drafts
the notice, what the facts template is, who calls counsel, who talks to the press.
[09](./09-operating-a-policy.md) §6 has the runbook skeleton.

---

## 15. Review checklist for any policy change

- [ ] Every claim is verifiable against the current code and vendors.
- [ ] Every new field, vendor, or model provider appears in the right section.
- [ ] Retention numbers match the code (`AI_JOB_RETENTION_DAYS`, backup window).
- [ ] The rights section names a working contact and the actual response time.
- [ ] Nothing in the marketing site contradicts the policy.
- [ ] The date changed, and the previous version is archived.
- [ ] Users were told, if the change is material.

Next: [05-privacy-law-map.md](./05-privacy-law-map.md) — which of these duties
actually applies to you.
