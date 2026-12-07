# 01 · Legal Foundations

Before the documents, the machine that produces them. This file is the vocabulary
and structure you need so that "the FTC has authority over data security" or "the
clause is void under § 59.1-578(B)" means something concrete.

---

## 1. What law is made of

There are four sources, in a rough hierarchy. Higher beats lower when they conflict.

| Layer | Who makes it | Example that touches MarkVault | How to read it |
| --- | --- | --- | --- |
| **Constitution** | We the people / amendment | First Amendment (scraping, speech), Fourth Amendment (government access to data) | Rarely operative for a small SaaS, but it bounds what statutes can do |
| **Statute** | Legislature (Congress; Virginia General Assembly) | FTC Act §5 (15 U.S.C. §45), COPPA (15 U.S.C. §6501), VCDPA (Va. Code §59.1-575 et seq.), DMCA (17 U.S.C. §512) | Written in general terms; the definitions section is where cases are won |
| **Regulation** | Agency under delegated authority | FTC COPPA Rule (16 C.F.R. Part 312), GDPR is technically a regulation, CCPA regulations (Cal. Code Regs. tit. 11) | More specific, more frequently amended, and where operational detail lives |
| **Case law** | Courts | *Specht v. Netscape* on browsewrap; *FTC v. Wyndham* on data security | Binds only courts under that court in the same hierarchy, but persuasive everywhere |
| **Contract** | You and the other party | Your Terms of Service, a DPA with a vendor | The lowest layer. It can allocate risk but cannot waive a statutory right |

Two consequences worth internalising:

- **A contract cannot override a statute.** If the VCDPA gives a Virginia consumer
  the right to delete their data, a terms clause saying "no deletions" is void, not
  merely unfair. Virginia says so explicitly: any term that waives or limits a
  consumer right is unenforceable (§59.1-578(B)).
- **Federal vs state is a real boundary.** Data privacy has no general federal
  statute, so state law leads. Data *security* enforcement is federal (FTC Act §5).
  Copyright is exclusively federal. Contract law is state law, which is why your
  terms pick one state.

### The federal/state split, practically

| Question | Who answers it |
| --- | --- |
| Can I enforce this clickwrap? | State contract law (plus federal arbitration law if there is an arbitration clause) |
| Do I have to honour a deletion request? | State privacy statute (Virginia, if you have 100k consumers) or GDPR |
| Did I misrepresent my security? | FTC Act §5, enforced by the FTC |
| Can I host a copy of someone's photo? | Federal copyright (17 U.S.C.), plus fair use |
| Do I owe sales tax on a $5 subscription? | State tax law, where the customer is (economic nexus) |

---

## 2. Who the law sees

"Person" in a statute rarely means only humans. Two categories:

- **Natural person**: a human being.
- **Legal person / entity**: a company, LLC, partnership, trust. It can own
  property, sign contracts, sue, and be sued.

The single most valuable thing an entity buys you is **limited liability**: the
company's debts and judgments stop at the company, not at your house. That shield
has exceptions (see §3), and it only exists if you actually treat the company as
separate.

| Structure | Liability | Tax | Paperwork | When it fits |
| --- | --- | --- | --- | --- |
| **Sole proprietorship** | Unlimited — you *are* the business | Pass-through on Schedule C | Almost none | Prototyping with no revenue and no data |
| **Single-member LLC** | Limited, if formalities are respected | Pass-through; can elect S-corp | Virginia SCC filing + annual registration fee; EIN; separate bank account | A one-person SaaS at $5/month — the usual answer |
| **Multi-member LLC** | Limited | Partnership pass-through | Operating agreement strongly advised | Two founders splitting equity |
| **C corporation** | Limited | Double tax unless S-election; QSBS eligible | Bylaws, board, stock, 83(b) elections | Venture funding, employee options |
| **S corp** | Limited | Pass-through with reasonable salary requirement | Payroll, stricter formalities | Profitable small company avoiding self-employment tax |

**Why this matters before a line of your policy is read by anyone:** if a user sues
over a privacy breach and you are a sole proprietor, the judgment attaches to you
personally. The privacy policy's promises ("we encrypt tokens") are a promise made
by *an entity*; if there is no entity, there is no shield behind the promise.

### Piercing the shield

Courts will disregard the entity ("pierce the veil") when the owner treats it as an
alter ego. The recurring facts:

- Commingled money — paying personal rent from the business account.
- No capitalisation — the LLC has $0 and no insurance, so the shield protects nothing.
- No formalities — no operating agreement, no minutes, no separate records.
- Fraud or misrepresentation through the entity.
- Personal guarantees — you signed one, so the debt is yours regardless.

**Undercapitalisation is the trap for software founders.** A liability shield around
an empty company plus a code bug that leaks tokens is a shield around nothing. Cyber
and technology E&O insurance is the second half of the protection
([07](./07-entity-and-operations.md) §8).

---

## 3. The four families of law an app touches

| Family | What it governs | Typical claim against an app | Governed by |
| --- | --- | --- | --- |
| **Contract** | Promises between specific parties | "You promised unlimited sync and throttled me"; "your terms bind me, so arbitrate" | State common law + UCC Art. 2 analogue for services |
| **Tort** | Duties owed to anyone, regardless of agreement | Negligence causing a breach; invasion of privacy; trespass to chattels (aggressive scraping) | State common law |
| **Statutory / regulatory** | Duties a legislature or agency imposes | FTC Act §5 unfair/deceptive practices; state privacy statutes; COPPA | The statute and its enforcement agency |
| **Intellectual property** | Ownership of intangible things | Copyright in archived media; trademark in the name "MarkVault"; trade secret in code | Federal (copyright, patent, trademark) + state (trade secret, right of publicity) |

Contract and tort overlap constantly. A data breach can be a **breach of the
confidentiality clause** (contract), **negligence** (tort), and an **unfair practice
under §5** (statute) at the same time, with three different plaintiffs.

---

## 4. "Jurisdiction" means three different things

This is the word that confuses beginners most, because lawyers use it for three
concepts.

1. **Prescriptive (legislative) jurisdiction** — does this jurisdiction's law apply
   to my conduct at all?
2. **Adjudicative (personal) jurisdiction** — can this court make me appear and be
   bound?
3. **Enforcement jurisdiction** — can this authority actually seize assets or fine me?

### Prescriptive: whose privacy law applies to a Virginia company?

| Regime | Test | Outcome for MarkVault |
| --- | --- | --- |
| **VCDPA** | Conducts business in Virginia **or** targets Virginia residents, **and** processes data of ≥100,000 consumers/year (or ≥25,000 plus >50% revenue from selling data) | Currently below the threshold, but you live in Virginia: the moment you cross the threshold, the statute you are most likely to be sued under is your own state's |
| **GDPR** | Art. 3(1) establishment in the EU; or Art. 3(2) offering goods/services to, or monitoring, people in the EU | If you market to EU users or track them, it applies even with no EU office — and Art. 27 then requires an EU representative |
| **CCPA/CPRA** | For-profit doing business in California, with ≥$25M revenue, ≥100k CA consumers/households, or ≥50% revenue from selling/sharing | Almost certainly not yet |
| **Other states** | Similar thresholds, typically 100k residents or 25k + revenue from sale | Not yet; see [05](./05-privacy-law-map.md) for the table |

The important pattern: **thresholds are the whole game.** Almost every US state
statute exempts small businesses, which is why the honest answer to "am I GDPR
compliant?" is often "GDPR does not apply to you yet, and here is what changes that".

### Adjudicative: can a court in Virginia force you to defend in California?

A court needs **minimum contacts** with the defendant plus **fair play and
substantial justice** (*International Shoe*). For internet businesses the working
test is **purposeful availment**: did you deliberately reach into the forum
(targeted ads, customers there, a contract with a forum choice), or did a user come
to you? Courts vary; *Zippo Mfg. v. Zippo Dot Com* (W.D. Pa. 1997) framed it as a
sliding scale of interactivity, and later cases ask whether the site intentionally
served the forum market.

**What a forum-selection clause does:** it converts that uncertain analysis into a
contractual answer. "Exclusive jurisdiction in Fairfax County, Virginia" is
enforceable against a business user in most US courts (*Carnival Cruise Lines v.
Shute*, 499 U.S. 585 (1991)) — **but not against an EU consumer**, who under the
Brussels I Regulation may sue in their own courts regardless of what your terms say.
That is why a good consumer ToS adds "nothing here removes mandatory protections of
your local law", which is exactly the sentence in MarkVault's terms §14.

### Enforcement: who can actually hurt you

| Enforcer | Power | Realistic worst case for a small SaaS |
| --- | --- | --- |
| Virginia Attorney General (VCDPA) | 30 days' notice to cure, then up to **$7,500 per violation** | Expensive but usually ends in a consent decree with a compliance programme |
| FTC (Act §5) | Civil penalties for order violations, injunctions, 20-year consent orders | Reputation and mandatory security programmes; the 2019 Facebook order was $5B because it violated an existing order |
| Private plaintiffs | Class actions for breach of contract, misrepresentation, statutory damages | The expensive one: one $5/month customer becomes 10,000 class members |
| X (platform) | Revoke your API access | Instant product death; the real reason to satisfy [08](./08-platform-requirements.md) |

**No private right of action** under the VCDPA — individuals cannot sue under it;
the AG must. That single fact tells you where your *litigation* risk actually comes
from: contract claims, not privacy statutes.

---

## 5. How to read a statute

Nearly every statute has the same skeleton. Read it in this order:

1. **Findings/purpose** (sometimes). Explains the harm; courts use it to interpret.
2. **Definitions.** Where the whole case lives. "Consumer", "sale", "sensitive
   data", "processor" are all defined, and the definitions carry exceptions.
3. **Scope and exemptions.** Who is covered, who is carved out. If you are outside
   scope, nothing else matters.
4. **Substantive duties.** What a covered entity must do (minimisation, consent,
   contracts with processors).
5. **Rights granted.** What individuals can demand of you.
6. **Enforcement, cure, penalties.** Who enforces, how, with what cap.
7. **Effective date and applicability.** Grandfathering, delayed obligations.

A concrete walk through the VCDPA:

| Step | What it says | Practical reading |
| --- | --- | --- |
| §59.1-575 | Defines "consumer" as a Virginia resident acting in an individual or household context; excludes commercial/employment contexts | B2B and employment data are out of scope |
| §59.1-576 | Applies to persons conducting business in the Commonwealth or targeting residents, processing ≥100,000 consumers, or ≥25,000 with >50% revenue from sale | Small apps are outside; exemptions for HIPAA, GLBA, nonprofits, and more |
| §59.1-577 | Rights: confirm, correct, delete, portability, opt out of targeted ads / sale / consequential profiling; respond within **45 days**, extendable once by 45 with notice | This is your DSAR clock |
| §59.1-578 | Duties: data minimisation, purpose limitation, security, no unlawful discrimination, consent for sensitive data, no selling precise geolocation; and §578(B) voids any contractual waiver of these rights | The minimisation duty is what a privacy policy's "why we collect this" section must justify |
| §59.1-579 | Processor contracts must contain specified terms (instructions, confidentiality, subprocessor flow-down, deletion, audit) | This is why vendor DPAs are boilerplate and why you should not sign a vendor's DPA without reading it |
| §59.1-580 | Data protection assessments for targeted ads, sale, sensitive data, and consequential profiling | A written record you keep, not something you file |
| §59.1-581–583 | AG enforcement, 30-day cure, $7,500/violation, no private right of action | Softer than GDPR in practice |

---

## 6. Standards that show up in every analysis

| Standard | Meaning | Where you meet it |
| --- | --- | --- |
| **Preponderance of the evidence** | More likely than not (>50%) | Ordinary civil cases, including contract |
| **Clear and convincing** | Highly probable | Fraud, some statutory claims, punitive damages |
| **Beyond reasonable doubt** | Near certainty | Criminal |
| **Reasonable person** | A hypothetical prudent person in the same position | Negligence, notice, good faith |
| **Material** | Important enough to affect the decision | Misrepresentation, breach |
| **Knowingly / willfully** | With awareness | Enhanced penalties; FTC order violations |
| **Strict liability** | Liability without proving fault | Product defects, statutory violations |
| **Good faith** | Honesty plus a reasonable commercial standard | Contract performance, UCC duties |

When a regulator says "your policy was deceptive", the finding is usually
**materiality plus knowledge**: you said "we do not share data", you shared it, and a
reasonable user would have cared. Under FTC law the test for deception is a
representation, omission, or practice likely to mislead a reasonable consumer in a
material way (*FTC Policy Statement on Deception*, 1983).

---

## 7. Remedies: what a court can actually do

| Remedy | What it is | Notes |
| --- | --- | --- |
| **Compensatory damages** | Put the plaintiff back where they were | Direct losses; contract damages must be foreseeable (*Hadley v. Baxendale*) |
| **Consequential damages** | Losses flowing from the breach beyond the price | Usually disclaimed in SaaS terms; disclaimers of them are enforced |
| **Punitive damages** | Punish | Contract: essentially unavailable. Tort/statute: possible |
| **Statutory damages** | Fixed per-violation amounts set by statute | Why class actions exist; $100–$1,000 per record adds up fast |
| **Liquidated damages** | A pre-agreed number | Enforceable only if a reasonable forecast of loss, not a penalty |
| **Restitution** | Give back what was unfairly obtained | Unjust enrichment |
| **Injunction** | Stop doing something | The remedy you fear from a copyright holder |
| **Specific performance** | Do exactly what you promised | Rare for services |
| **Declaratory judgment** | A court says what the rights are, before harm | Useful to pre-empt a dispute |

This table explains the shape of every SaaS terms document: cap the compensatory
claim (limitation of liability), exclude the consequential ones (because a user
claiming lost business from downtime is unlimited risk), and carve out the things
courts will not let you exclude (gross negligence, fraud, IP indemnity is often
mutual instead).

---

## 8. Time is a clause

| Clock | Rule | Where |
| --- | --- | --- |
| **Statute of limitations** | Contract: 3–6 years depending on state and contract type; Virginia: 3 years for oral, 5 for written contracts (Va. Code § 8.01-246) | A short limitations clause in consumer terms is often unenforceable |
| **Cure period** | VCDPA: 30 days after AG notice | The safest assumption is "fix it in 30 days or litigate" |
| **Response deadline** | VCDPA 45 days (+45 extension); GDPR one month (+2) | Your DSAR runbook needs a calendar entry, not good intentions |
| **Breach notification** | GDPR 72 hours to the supervisory authority; Virginia's breach statute (§ 18.2-186.6) requires notice "without unreasonable delay" | [09](./09-operating-a-policy.md) §6 |
| **Notice of changes** | Contract law: reasonable notice; your own terms may promise 14 days (MarkVault does for price changes) | Promise less than you can deliver, then deliver more |
| **Tax** | Annual filing, monthly/quarterly sales tax | [07](./07-entity-and-operations.md) §6 |

---

## 9. Where to read the primary sources

Never trust a summary (including this one) when a specific obligation matters.

| Source | For |
| --- | --- |
| `law.lis.virginia.gov` | Every Virginia statute, including the VCDPA (§59.1-575 to §59.1-585) |
| `uscode.house.gov` | Federal statutes (15 U.S.C. §45, 17 U.S.C. §512, 15 U.S.C. §6501) |
| `ecfr.gov` | Federal regulations, e.g. 16 C.F.R. Part 312 (COPPA Rule) |
| `ftc.gov/business-guidance` | The FTC's own plain-language explanation of what it enforces |
| `eur-lex.europa.eu` | GDPR text (Regulation (EU) 2016/679), Rome I, Brussels I |
| `courtlistener.com` | Free full-text opinions |
| Your state bar's practice guides; the Virginia AG's consumer protection site | Local procedure and enforcement posture |

---

## 10. Applied to this repo

| Idea from this file | Where you can see it in MarkVault | Why it is there |
| --- | --- | --- |
| Legal person | `DOCS/business/07` recommends an LLC before charging | The shield is the point of the entity |
| Contract as lowest layer | `src/app/terms/page.tsx` §14 adds the consumer-law carve-out | A forum clause cannot strip EU consumer rights |
| Statute thresholds | Terms §1–§2, privacy policy §1 | Scope statements decide which obligations bind |
| Notice as a factual claim | Privacy policy §7 promises payload limits and redaction | The code in `src/lib/ai/prompt.ts` and `src/lib/ai/redact.ts` is the evidence |
| Enforcement mechanism | Terms do not promise an SLA | A promised uptime is a contract claim waiting to happen |
| No private right of action | VCDPA is AG-only; your real exposure is contract and card-network disputes | Where to spend legal budget |

Next: [02-contract-mechanics.md](./02-contract-mechanics.md) — how a promise becomes
something a court will enforce.
