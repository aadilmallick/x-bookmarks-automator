# 05 · Privacy Law Map

Which privacy law applies to a small US SaaS, what each one demands, and how to tell
when the answer changes. Everything here is a threshold question — most statutes
deliberately exempt small businesses, and knowing the threshold is worth more than
knowing the duties.

---

## 1. There is no general federal privacy statute in the US

What exists federally is **sectoral** and **enforcement-driven**:

| Statute | Covers | Applies to MarkVault? |
| --- | --- | --- |
| **FTC Act §5** (15 U.S.C. §45) | Unfair or deceptive practices, including broken security promises | **Yes.** The FTC can act on a false policy or unreasonable security |
| **COPPA** (15 U.S.C. §6501; 16 C.F.R. Part 312) | Data of children under 13 | Yes, in the sense of "do not have any" |
| **GLBA** | Financial institutions | No |
| **HIPAA** | Health care covered entities/business associates | No |
| **FERPA** | Education records | No |
| **ECPA / Stored Communications Act** | Interception and stored communications | Marginally — do not read others' private messages |
| **CFAA** (18 U.S.C. §1030) | Unauthorized computer access | Relevant to scraping and to being scraped |
| **DMCA §512** | Host liability safe harbour | Adjacent (archived media) |
| **CASE Act** | Small copyright claims tribunal | Adjacent |
| **State breach statutes** | Notification after a breach | **Yes** (Virginia § 18.2-186.6) |

**The FTC matters more than any state privacy act for a company this size.** It
enforces outcomes: a policy that says "we encrypt tokens" and does not, a security
programme that leaves a database open, a cancellation flow designed to trap people.
Its remedies are consent orders with 20-year compliance obligations, which are far
more operationally painful than a fine.

---

## 2. State comprehensive privacy laws

Twenty-plus states had a comprehensive consumer privacy statute in force or scheduled
by 2026. They are variations on two templates: the **Virginia/Colorado model** (AG
enforcement, no private right of action, cure period) and the **California model**
(private right of action only for breaches, plus a dedicated agency).

| State | Statute | In force | Threshold (roughly) | Enforcement |
| --- | --- | --- | --- | --- |
| **Virginia** | VCDPA, Va. Code §§59.1-575–585 | 1 Jan 2023 | 100k consumers, or 25k + >50% revenue from selling data | AG only, 30-day cure, $7,500/violation |
| **California** | CCPA/CPRA, Civ. Code §1798.100 et seq. | 2020 / 2023 | >$25M revenue, or 100k consumers/households, or >50% revenue from selling/sharing | CPPA + AG; private right of action for breaches |
| **Colorado** | CPA, C.R.S. §6-1-1301 et seq. | 1 Jul 2023 | 100k consumers, or 25k + revenue from selling | AG/DAs, 60-day cure |
| **Connecticut** | CTDPA | 1 Jul 2023 | 100k consumers, or 25k + >25% revenue from selling | AG, 60-day cure |
| **Utah** | UCPA | 31 Dec 2023 | 100k consumers, or 25k + >50% revenue from selling | AG |
| **Texas** | TDPSA | 1 Jul 2024 | Not a small-business threshold in the same way — check current text | AG |
| **Oregon, Montana, Delaware, Iowa, Tennessee, Indiana, New Jersey, New Hampshire, Kentucky, Maryland, Minnesota, Rhode Island…** | Various | 2024–2026 | Usually 100k consumers, or 25k + revenue from sale | AG (Maryland also has a broad "sale" definition that sweeps in some ad tech) |

Virginia's numbers, verbatim from §59.1-576:

> "…(i) during a calendar year, control or process personal data of at least 100,000
> consumers or (ii) control or process personal data of at least 25,000 consumers and
> derive over 50 percent of gross revenue from the sale of personal data."

**Where MarkVault stands:** below every threshold. A $5/month consumer app with a
read-only bookmark archive and no ad business is precisely the case these statutes
were written to leave alone. That will stay true until either user volume grows by
two orders of magnitude or the product starts monetising data — and the second one
is a business decision you control.

**What to do anyway:** the *content* of the policies is nearly identical to what the
statutes require (notice, purposes, retention, rights, processors, deletion). Writing
to the VCDPA standard now means crossing the threshold later is a process change, not
a rewrite.

### 2.1 The VCDPA in operational detail

| Obligation | Section | What it demands of you |
| --- | --- | --- |
| Transparency | §59.1-578(A)(1) | A privacy notice with purposes and categories, "reasonably accessible, clear and meaningful" |
| Purpose limitation | §59.1-578(A)(2) | No incompatible processing without consent |
| Security | §59.1-578(A)(3) | Reasonable administrative, technical, physical safeguards proportionate to the data |
| No unlawful discrimination | §59.1-578(A)(4) | Including discrimination for exercising rights (§59.1-577(A)(6)) |
| Sensitive data consent | §59.1-578(A)(5) | Consent required; known-child data per COPPA |
| No selling precise geolocation | §59.1-578(A)(6) | Absolute |
| Rights | §59.1-577 | Confirm, correct, delete, copy, opt out; 45 days (+45 with notice) |
| Appeals | §59.1-577(C) | If you refuse, tell the consumer how to appeal, and document it |
| Processor contracts | §59.1-579 | Written terms: instructions, confidentiality, subprocessor flow-down, deletion, audit cooperation |
| Assessments | §59.1-580 | Written DPAs for targeted ads, sale, sensitive data, consequential profiling |
| No waiver | §59.1-578(B) | Any contract term waiving these rights is void |

The **appeal right** is the one most often missed. If you deny a deletion request
(the usual ground: legal retention), you must tell the person how to appeal and keep
a record of the decision.

---

## 3. GDPR: when a US company is in scope

GDPR applies on two independent bases (Art. 3):

| Basis | Test | Practical trigger |
| --- | --- | --- |
| **Establishment** (Art. 3(1)) | You have an EU establishment and process data in the context of its activities | An EU office, employee, or subsidiary |
| **Targeting** (Art. 3(2)(a)) | You offer goods or services to data subjects in the Union | Marketing in EU languages/currencies, EU-only shipping, ads targeted at EU users, an app in an EU store |
| **Monitoring** (Art. 3(2)(b)) | You monitor behaviour taking place in the Union | Analytics that profile EU users, behavioural advertising |

A US-only app that happens to have a few European users is usually **not** in scope —
the test is whether you *target* the Union, not whether a European stumbled in. But:

- **Offering** is easy to establish accidentally: listing EUR prices, running ads in
  the EU, a `.eu` domain, translated UI.
- **Monitoring** is broader than people expect: a persistent identifier plus
  profiling counts.
- If you are in scope under Art. 3(2), **Art. 27 requires an EU representative** (a
  named person or company in a member state, published in the policy). That is a real
  annual cost, and it is the obligation most often missed.

### What GDPR changes about the document

| GDPR extra | What it looks like |
| --- | --- |
| **Lawful basis per purpose** (Art. 6) | "Contract" for account and bookmarks; "legitimate interests" for security logging; "consent" for anything optional |
| **Special-category data** (Art. 9) | Bookmark text can reveal health, politics, religion — and you are not deliberately collecting it. Say you do not use it for those purposes |
| **Rights with deadlines** | One month, extendable by two |
| **Records of processing** (Art. 30) | A written inventory of purposes, categories, recipients, retention, transfers |
| **DPO** (Art. 37) | Only for large-scale monitoring or special-category processing; not for MarkVault today |
| **DPIA** (Art. 35) | For high-risk processing; the VCDPA assessment is the same exercise |
| **Transfers** (Ch. V) | SCCs or an adequacy decision; the EU–US Data Privacy Framework is an adequacy decision for certified US organisations |
| **72-hour breach notice** | A runbook, not a paragraph |
| **Fines** | Up to €20M or 4% of global turnover, whichever is higher |

For a small operator the honest posture is: not in scope today, so do not claim GDPR
compliance — instead build the policy so that becoming in scope is a documentation
exercise. **Never write "GDPR compliant" in marketing** unless you can produce the
Art. 30 record, the DPA contracts, the transfer mechanism, and the representative.

### 3.1 UK GDPR

Post-Brexit, the UK has its own version plus the Data Protection Act 2018 and the
ICO as regulator. Practically: same structure, separate representative requirement,
separate adequacy status. If you target the UK, add a UK representative.

---

## 4. Platform terms as a fourth regulator

X, Stripe, Google, and Apple impose data rules contractually, and their remedy
(revocation) is faster than any regulator's.

| Platform rule | Typical requirement | Where it lands in the product |
| --- | --- | --- |
| X developer terms | Use data only for the stated purpose; do not redistribute or sell; honour revocations and deletions; disclose your data practices | Scopes, disconnect flow, policy §3–§4, **deletion propagation** (not implemented) |
| Stripe services agreement | Do not store card data; accurate business description; honour refunds; comply with card-network rules | Billing flow, `STRIPE_*` handling |
| Google OAuth | Accurate app name/logo, privacy policy URL, scope justification, Limited Use if sensitive scopes | Login buttons, policy URL |
| Apple App Store (if wrapped) | Privacy "nutrition label", in-app account deletion if account creation exists | Would need self-serve deletion |
| Vercel / Supabase | DPA by acceptance, sub-processor lists, regional processing | Vendor records |

Note the pattern: **platform terms often require more than the law does.** Apple's
account-deletion requirement applies to apps with account creation
regardless of whether any privacy statute covers you. X's deletion rules apply
regardless of the VCDPA threshold.

---

## 5. International transfers

| Destination | Mechanism | What you must say |
| --- | --- | --- |
| US (Supabase Oregon, Vercel, Stripe) | SCCs, or the EU–US DPF if the vendor is certified | "Data is processed in the United States under the standard contractual clauses" |
| Anywhere else | Adequacy decision, or SCCs + transfer impact assessment | Same, named |

MarkVault's policy §13 says "processed in the United States" — that is accurate and
sufficient for a notice that is not GDPR-scoped. If GDPR ever applies, add the
mechanism and the vendor certifications.

---

## 6. Sector-specific and adjacent rules to know about

| Regime | Why it might matter later | Trigger |
| --- | --- | --- |
| **EU AI Act** | Transparency duties for general-purpose AI and for certain downstream uses; disclosure of AI interaction | Offering AI features to EU users at scale |
| **EU Digital Services Act** | Notice-and-action, transparency for platforms with user content | Hosting public user content (MarkVault does not) |
| **EU Data Act** | Cloud switching, data access | Enterprise customers in the EU |
| **US state AI laws** (e.g. Colorado's AI Act) | Disclosure and impact assessments for consequential decisions | Making automated decisions about people's access to services |
| **State auto-renewal laws** (CA, NY, and others) | Clear disclosure, affirmative consent, easy cancellation | **Already relevant** — subscriptions |
| **CAN-SPAM / GDPR e-marketing** | Consent and unsubscribe for marketing email | Sending any marketing email |
| **PCI DSS** | Card data handling | Only if you touch card numbers (Stripe Elements keeps you out) |
| **Accessibility** (ADA, EU Accessibility Act) | Accessible interface | Users in the EU from mid-2025; ADA litigation risk in the US |

---

## 7. How to decide what applies: a decision procedure

1. **Where do your users live, and do you target any jurisdiction deliberately?**
   (Targeting is a fact about marketing and pricing, not about traffic logs.)
2. **What data do you process, and is any of it sensitive or about children?**
3. **Do you meet the numeric threshold of any state statute?** (Almost certainly not
   yet.)
4. **Do any platform contracts impose their own rules?** (Yes: X, Stripe.)
5. **What do your own published promises say?** (FTC §5 makes those binding
   regardless of any statute.)
6. **What does your card processor require?** (Stripe's agreement is a contract you
   already accepted.)

Step 5 is the one people skip, and it is the one that actually generates exposure for
a small app. The FTC does not need a privacy statute to act on a false statement.

---

## 8. What changes when you grow

| Milestone | What newly applies | Cost |
| --- | --- | --- |
| First paying customer | Consumer contract law, auto-renewal rules, refund obligations, sales tax nexus analysis | Compliance time; Stripe fees |
| A few thousand users | Security expectations rise; a breach becomes reportable; cyber insurance becomes actionable | Premiums; incident readiness |
| 25k–100k users | Approaching state thresholds; assessments, appeals process, processor DPAs | Documentation; possibly an EU/UK representative if you market there |
| Entering the EU deliberately | GDPR, Art. 27 representative, SCCs, DPO analysis | Real money, real processes |
| Selling to businesses | DPAs, security questionnaires, SOC 2 aspirations | Months |
| Fundraising / acquisition | Diligence on the whole stack: entity, IP assignments, contracts, privacy posture | Cleanup is 10× cheaper done continuously |

The point of writing a good policy now is not that it is legally required today. It is
that the marginal cost of doing it properly is a few hours, and the marginal cost of
retrofitting it under a regulator's deadline is measured in weeks.

Next: [06-legal-jargon.md](./06-legal-jargon.md).
