# 02 · Contract Mechanics

A Terms of Service is a contract. If it is not a contract, it is a wish. This file
covers how a contract forms over the internet, what its parts are for, and which
clauses courts refuse to enforce.

---

## 1. Formation: five elements

| Element | What it means | What fails it |
| --- | --- | --- |
| **Offer** | A definite proposal with clear terms | "We might offer a paid plan" — too vague to accept |
| **Acceptance** | Unqualified agreement to that offer | "I accept, but only if you also…" — that is a counter-offer |
| **Consideration** | Something of value each side gives | A promise with no exchange is a gift; courts will not enforce gifts |
| **Intent** | Both sides meant to be legally bound | "Subject to contract", letters of intent, a joke |
| **Capacity** | Legal ability to bind oneself | Minors, people lacking capacity, unregistered foreign entities |

For a free plan, consideration is the interesting one: you give the service, the
user gives **permission and promises** — the licence to process their data, the
promise not to abuse the API, the promise to arbitrate. Those are enough; courts
have enforced free-service terms for decades. But a purely one-sided promise
("we may do anything, you may do nothing, and you owe us nothing") invites an
unconscionability argument if it is ever litigated.

**Minors**: a contract with a minor is voidable *by the minor* (not by you). In
Virginia and most states the age of majority is 18. That is why terms say "you must
be at least 13" — below 13, COPPA applies and you need verifiable parental consent,
which no small SaaS wants ([05](./05-privacy-law-map.md) §2.4).

---

## 2. Assent over the internet: four patterns

The entire enforceability question for a web app is **did the user manifest assent
to these specific terms**. Courts sort the patterns like this, strongest first:

| Pattern | What the user sees | Enforceable? | Key case |
| --- | --- | --- | --- |
| **Signed / negotiated** | A signature or explicit e-signature | Almost always | ESIGN Act, UETA |
| **Clickwrap** | A checkbox or a "I agree" button **before** the action, with a link to the terms | Usually yes — this is the gold standard | *Fteja v. Facebook*, 841 F. Supp. 2d 829 (S.D.N.Y. 2012) |
| **Sign-in wrap** | "By signing in you agree to the Terms" directly above the button | Usually yes if conspicuous | *Meyer v. Uber Techs.*, 868 F.3d 66 (1st Cir. 2017) |
| **Browsewrap** | A footer link, no statement that use means agreement, terms possibly not even on the page | Usually no | *Specht v. Netscape*, 306 F.3d 17 (2d Cir. 2002); *Nguyen v. Barnes & Noble*, 763 F.3d 1171 (9th Cir. 2014) |
| **Shrinkwrap** | Terms inside the box, accepted by using the product after a chance to return it | Yes, if the chance to reject is real | *ProCD v. Zeidenberg*, 86 F.3d 1447 (7th Cir. 1996) |

Three factors decide close cases:

1. **Conspicuousness** — is the notice where the user is actually looking, or below
   the fold behind a scroll?
2. **Timing** — before the commitment, not after. Terms that appear only at the end
   of onboarding bind nobody.
3. **Continued-use language** — "by creating an account you agree" plus a visible
   link is far stronger than a footer link.

> **How MarkVault handles this now.** The sign-in form
> (`src/components/login-form.tsx`) carries the sentence "By signing in you agree to
> the Terms of Service and Privacy Policy", with both documents linked, directly
> under the sign-in buttons and above the error slot. That is the *Meyer* sign-in
> wrap, and it is the cheapest enforceable shape: no checkbox, one extra line of
> copy. Still outstanding for a real assent record: nothing stores *which version* of
> the terms was accepted, or when — see §3 and
> [09](./09-operating-a-policy.md) §2.

### Incorporation by reference

You can pull other documents into the contract: "Our Data Processing Addendum at
`/dpa` is part of these terms." Requirements: the reference must be clear, the
document must exist and be available, and it must not contradict the main terms
unpredictably. Use an **order of precedence** clause when several documents exist
(main terms → AUP → DPA → order form), because they will eventually disagree.

---

## 3. E-signature and "clicking is signing"

- **ESIGN Act** (15 U.S.C. §7001): a signature, contract, or record may not be
  denied legal effect solely because it is electronic, where the parties consented
  and can access the record.
- **UETA**, adopted in Virginia as the Uniform Electronic Transactions Act
  (Va. Code § 59.1-479 et seq.): the state-law equivalent.
- Practical consequence: a checkbox plus a timestamp plus the version of the terms
  in force is a signature. **Store those three things.** Without a record of *which
  version* a user accepted and *when*, you can prove there was a contract but not
  which one — which is the same as losing the argument you cared about.

---

## 4. What is inside a contract

### The functional blocks

| Block | Question it answers | MarkVault example |
| --- | --- | --- |
| **Definitions** | What do the capitalised words mean? | "Service", "Content", "Pro plan" |
| **Scope / grant** | What am I allowed to do? | Terms §1: read, organise, export |
| **Obligations (covenants)** | What must each party *do*? | Pay the subscription fee; do not resell |
| **Representations and warranties** | What facts does each side *promise are true*? | "You own the X account you connect" |
| **Conditions** | What must happen before an obligation triggers? | Pro features unlock only after Stripe confirms payment |
| **Discretionary rights** | What may a party do at its option? | "We may change features" |
| **Risk allocation** | Who bears which loss? | Disclaimers, limitation of liability, indemnity |
| **Term and termination** | How does it end, and what survives? | Terms §10 |
| **Boilerplate** | The machinery that makes the rest work | Severability, notices, governing law |
| **Signature / acceptance** | Evidence of assent | Sign-in wrap, checkbox, order form |

### Words that carry weight

| Wording | Legal effect |
| --- | --- |
| **shall / must** | Mandatory obligation; breach if not done |
| **may** | Discretionary; the other side cannot compel it |
| **will** | Usually a promise about the future; read the context |
| **best efforts** | A high, vaguely defined standard — avoid |
| **commercially reasonable efforts** | The usual compromise; measured against industry practice |
| **including** | Usually non-exhaustive ("including but not limited to") |
| **sole discretion** | Broad, but still subject to the implied duty of good faith |
| **material breach** | Breach serious enough to justify termination |
| **provided that** | Introduces a condition or exception |
| **notwithstanding** | Overrides what came before; the clause that wins a fight |

### Representations vs warranties (the distinction that costs money)

- **Representation**: a statement of past or present fact, which induced the other
  side to sign. False → misrepresentation, possibly rescission or tort damages.
- **Warranty**: a promise about the quality or characteristics of what is delivered.
  Breached → damages, and a disclaimer can eliminate it.
- **Covenant**: a promise about future conduct.

A disclaimer can kill a warranty. It cannot kill a representation you knew to be
false, and it cannot disclaim fraud. This is why contracts say "**except as expressly
set forth, we make no representations or warranties**" — the belt-and-braces form.

---

## 5. Risk allocation: the four tools

Every commercial contract moves risk around with the same four instruments.

### 5.1 Disclaimer of warranties

Standard shape: "THE SERVICE IS PROVIDED 'AS IS' AND 'AS AVAILABLE', WITHOUT
WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE, AND NON-INFRINGEMENT."

- **Must be conspicuous** for consumer contracts. ALL CAPS is not decoration; UCC
  §2-316 and state consumer statutes require it to be noticeable, and EU law
  requires it to be in plain, intelligible language or it fails entirely.
- **Cannot disclaim** what you actually promised. If your marketing page says "media
  is archived even after deletion", an "as is" clause does not erase that promise —
  the FTC §5 analysis looks at the *overall* impression, not the small print.

### 5.2 Limitation of liability

Two moving parts:

1. **Excluded damages**: indirect, incidental, special, consequential, punitive,
   lost profits, lost data, business interruption.
2. **A cap**: "the greater of the amount paid in the last 12 months or $50."

Enforceability limits you should assume:

| Limit | Effect |
| --- | --- |
| Gross negligence, willful misconduct, fraud | Cannot be capped in most jurisdictions |
| Death or personal injury | Cannot be capped |
| Breach of confidentiality | Courts often refuse to cap it; carve it out explicitly |
| IP indemnity | Usually carved out because enterprise customers require it |
| Consumer contracts in the EU | A cap that leaves the consumer with no remedy is an unfair term (Directive 93/13/EEC, Annex point 1(a)) |
| UCC §2-719 | A remedy can fail of its essential purpose; then the cap falls away |

For a $5/month subscription, a cap of "$50 or 12 months of fees" is standard and
defensible. What is *not* defensible is the same cap applied to a data breach where
you were reckless.

### 5.3 Indemnity

An indemnity is a promise to stand in someone's shoes if a third party sues them.
Anatomy:

- **Indemnifying party** — who pays.
- **Indemnified party** — who is protected.
- **Trigger** — claims arising from what? (usually: your breach, your content, your
  infringement of someone's IP).
- **Procedure** — notice, control of the defence, cooperation, no settlement
  without consent.
- **Scope** — defence costs, damages, settlements; "hold harmless" adds your own
  losses.
- **Caps and exclusions** — does the general liability cap apply?

Direction matters. A *customer*-friendly SaaS contract is mutual for IP claims and
one-way (customer indemnifies you) for the customer's own content and misuse. Terms
for a consumer app usually skip customer indemnity — a consumer has no budget for it
and the clause reads as overreach.

MarkVault's terms have no indemnity clause at all. That is a defensible choice for a
$5 consumer product: the exposure you would shift is small, and a one-sided
indemnity invites a consumer-protection challenge. Enterprise customers will ask for
one; add it then, not now.

### 5.4 Insurance

You cannot insure a promise you disclaimed, and a disclaimer does not create money
to pay a judgment. Cyber liability (breach response, notification costs, regulatory
defence) and technology E&O (failure to perform, professional services) are the two
policies that convert an unlimited risk into a premium. See
[07](./07-entity-and-operations.md) §8.

---

## 6. Term, termination, survival

| Concept | Meaning | Careful drafting |
| --- | --- | --- |
| **Term** | How long the contract lasts | Month-to-month with automatic renewal, terminating on cancellation |
| **Termination for convenience** | Either side ends it for any reason with notice | Consumers: "you may stop at any time; we may terminate with 30 days' notice" |
| **Termination for cause** | Ends on material breach after a cure period | Define cure period (10–30 days) and what notice looks like |
| **Suspension** | Pause without ending | Essential for non-payment and abuse; say what restores service |
| **Effect of termination** | What happens to data and money | Export window, deletion timeline, no refund of prepaid fees (unless required) |
| **Survival** | Which clauses outlive the contract | Confidentiality, IP, liability limits, governing law, and accrued payment obligations |

The classic drafting failure is a termination-for-convenience right with no notice
period and no export window: users lose access to the data the product existed to
protect, which is both bad will and, in the EU, potentially a breach of the data
portability right.

---

## 7. Boilerplate, clause by clause

| Clause | What it does | Failure mode if missing |
| --- | --- | --- |
| **Entire agreement / merger** | Nothing outside this document counts | A user points at your pricing page's "unlimited" claim |
| **Order of precedence** | Which document wins | Your DPA and terms say different things about deletion |
| **Severability** | One bad clause does not kill the contract | A court strikes the arbitration clause and takes the rest with it |
| **No waiver** | Failing to enforce once does not waive the right | You never enforce a rule, then cannot |
| **Assignment** | Can either side transfer the contract? | You sell the company; the contract does not transfer |
| **Change of control** | Does an acquisition need consent? | Customer contracts die in an acquisition |
| **Notices** | How formal communication happens | You cannot prove you told anyone anything |
| **Force majeure** | Excused performance for events beyond control | A cloud outage becomes a breach (arguably — most outages are foreseeable third-party risk) |
| **No third-party beneficiaries** | Only the parties can enforce | X users, whose posts you archive, claim rights under your contract |
| **Headings** | Navigation only | Cosmetic |
| **Counterparts / e-signature** | Signing separately is fine | Minor |
| **Relationship of parties** | Not partners, not agents | Tax and agency confusion |
| **Publicity** | Can you name the customer? | Enterprise customers refuse; default to "no" |

---

## 8. Dispute resolution

Three separate clauses, often confused:

1. **Governing law (choice of law)** — which state's rules a court applies.
2. **Forum selection / venue** — which court hears it. "Exclusive jurisdiction of the
   state and federal courts located in Fairfax County, Virginia."
3. **Arbitration** — private adjudication instead of court, with a waiver of class
   actions (*AT&T Mobility v. Concepcion*, 563 U.S. 333 (2011), upheld such waivers
   against state-law attacks).

| Choice | Upside | Cost |
| --- | --- | --- |
| Courts + your home venue | Simple, no fees, you can always sue for IP infringement | You may still be dragged into a foreign consumer's court; class actions possible |
| Arbitration (AAA/JAMS) | No class actions, private, usually cheaper for one dispute | Upfront filing fees (~$300–$2,000+), consumer-protection challenges, you pay the arbitrator's hourly rate; bad for small claims |
| Small-claims carve-out | Keeps trivial disputes out of arbitration | Drafting discipline needed |

For a consumer SaaS at this scale, courts + home venue + the mandatory-consumer-law
carve-out (what MarkVault has) is the low-complexity choice. Arbitration becomes
worth it when a class action becomes plausible — i.e. when you have enough users to
attract a plaintiffs' firm.

---

## 9. Content licences and copyright, briefly

The user's content is not yours. To store and display it you need a licence, which
is what terms §5 grants: a limited, non-exclusive licence to host, copy, transmit,
and process the content **for the purpose of providing the service**.

| Drafting knob | What it controls | MarkVault's position |
| --- | --- | --- |
| **Scope** | What you may do with the content | Store, copy, process, display, export |
| **Sublicensable** | May you authorise processors? | Yes, necessarily (Supabase, AI Gateway) |
| **Transferable** | Survives a sale of the company? | Implied by "successors" in most terms; address it |
| **Duration** | Until deleted or export | "For as long as you keep it here" |
| **Moral rights** | Attribution/integrity rights (EU, some US states) | A waiver or consent is advisable for derivative processing |
| **Feedback** | Can you use suggestions without paying? | Common; keep it non-confidential |

Two adjacent regimes:

- **DMCA §512 safe harbour**: protects you from liability for *user*-uploaded
  infringing material if you designate an agent with the Copyright Office, post the
  agent's contact, and act on takedown notices. MarkVault does not host user
  uploads — it copies content the user already had access to — so the harbour is
  less central, but archiving third-party media is exactly the fact pattern where a
  rights holder writes a letter. Registering an agent is cheap insurance
  ([07](./07-entity-and-operations.md) §9).
- **Fair use** (17 U.S.C. §107): four factors — purpose and character, nature of the
  work, amount used, market effect. Personal archiving of posts you already saved is
  a strong case; republishing them publicly is a weak one. See
  [10](./10-case-law.md) §6 for *Warhol v. Goldsmith*.

---

## 10. Interpretation: how a fight about wording is decided

| Rule | Meaning | Who it helps |
| --- | --- | --- |
| **Plain meaning** | Ordinary meaning at the time of contracting | The drafter, usually |
| **Contra proferentem** | Ambiguity is read against the party who wrote it | The consumer |
| **Specific over general** | A specific clause beats a general one | Whoever wrote both |
| **Ejusdem generis** | A general word after a list is limited to that list's kind | The narrower reading |
| **Expressio unius** | Mentioning one thing excludes others | The narrower reading |
| **Course of dealing / performance** | How the parties actually behaved | Whoever behaved consistently |
| **Parol evidence rule** | Prior negotiations cannot contradict a fully integrated writing | The drafter with a merger clause |
| **Good faith and fair dealing** | Implied in every contract | The weaker party |
| **Unconscionability** | Grossly unfair terms at formation are unenforceable | The consumer |

Practical translation: **ambiguity is a bug you ship to your own detriment.** If a
sentence could be read two ways, your customer's reading is the one a court will
probably adopt, and the FTC will ask whether your marketing implied the same thing.

---

## 11. Annotated excerpt: MarkVault's own limitation of liability

From `src/app/terms/page.tsx` §12, with the machinery labelled:

> "To the maximum extent the law allows, we are not liable for indirect, incidental,
> special, or consequential damages, or for lost data, profits, or goodwill."
>
> — *Exclusion of consequential damages. "To the maximum extent the law allows" is
> the enforceability valve: it concedes the categories a jurisdiction will not let
> you exclude.*

> "Our total liability for any claim relating to the service is limited to the
> greater of the amount you paid us in the 12 months before the claim, or $50."
>
> — *The cap. The "$50 floor" exists so the clause is not illusory for a free-tier
> user, and so a small claim has a real remedy.*

> "Nothing here limits liability that cannot be limited by law."
>
> — *The savings clause. Gross negligence, fraud, and personal injury stay in play
> whether or not a statute says so.*

What is missing, deliberately: no arbitration clause, no jury waiver, no
indemnity, no class-action waiver. Each is a risk-shifting tool that a consumer
product can defer until it has the volume to attract litigation — and, per
[09](./09-operating-a-policy.md) §8, add with counsel when it does.

---

## 12. The questions a lawyer will ask about your terms

Use this as a self-test before paying for an hour of review.

1. How does a user **manifest assent**, and what record do you keep of *which*
   version and *when*?
2. Which promises appear in **marketing copy** that the terms do not back?
3. Is the liability cap **conspicuous**, and does it survive a free-tier user?
4. What happens on **termination** — how long does the user have to export?
5. Which clauses **survive**, and does the survival list match your intent?
6. If a **processor** breaches, who is liable to the user, and does your vendor DPA
   match your terms?
7. Does any clause **strip a statutory right** (VCDPA or GDPR)? It is void, and it
   signals bad faith to a regulator.
8. Is the **governing law** the state where you actually are, and does the consumer
   carve-out protect you from an unenforceable forum clause abroad?

Next: [03-terms-of-service-playbook.md](./03-terms-of-service-playbook.md).
