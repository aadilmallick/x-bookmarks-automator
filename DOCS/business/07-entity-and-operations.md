# 07 · Entity, Money, and Operations

The paperwork side: what to form, what to register, how subscriptions are taxed, how
to own the code, what to insure, and which recurring filings exist if you operate from
Virginia.

> Verify every fee and filing requirement before you act. Rates change, localities
> differ, and this chapter is a map, not a filing service. Virginia's State
> Corporation Commission (`scc.virginia.gov`) and Fairfax County's tax
> administration publish the current numbers.

---

## 1. Choosing the entity (summary of [01](./01-legal-foundations.md) §2)

For a one-person SaaS at $5/month, the default is a **single-member LLC**:

| Consideration | LLC | C corp |
| --- | --- | --- |
| Liability shield | Yes, if formalities respected | Yes |
| Tax filing | Pass-through on Schedule C by default; S-corp election later | Corporate return + payroll |
| Admin burden | Low (registered agent, annual registration fee) | Bylaws, board, minutes, stock ledger |
| Investor readiness | Poor — VCs rarely invest in LLCs | Standard |
| QSBS (tax-free gains on exit) | Not available | Available if qualified |
| Convertibility | Can convert to a corp later, with cost | Already there |
| Cost to start | ~$100 Virginia filing + agent | ~$100–$500 + incorporation kit |

Rules of thumb:

- **Solo, bootstrapped, charging consumers:** LLC.
- **Planning to raise venture capital:** C corp from day one. Converting later is
  possible but generates paperwork and tax friction.
- **Never:** a sole proprietorship once money or third-party tokens are involved.

### Formalities that keep the shield intact

1. **Separate bank account and card.** No personal spending from it.
2. **Written operating agreement**, even single-member — it defines what happens on
   death, disability, or a sale.
3. **Reasonable capitalisation** and **insurance** (a shield around an empty company
   is not a shield).
4. **Contracts in the entity's name**, including Stripe, Supabase, and Vercel.
5. **Sign personally only when necessary**, and know that a personal guarantee
   defeats the shield for that debt.
6. **Annual filings.** Virginia requires an annual registration fee and updated
   registered agent/principal office information.

---

## 2. Formation sequence (Virginia)

1. **Check the name** against the SCC's clerk's information system and Virginia
   trademark records; also check `uspto.gov` and the relevant domain.
2. **Appoint a registered agent** — you, or a commercial agent (a commercial agent
   keeps your home address off the public record; worth it if you work from home).
3. **File articles of organization** with the SCC (online filing is cheaper and
   usually same-day).
4. **Get an EIN** from the IRS (free, immediate online).
5. **Adopt an operating agreement**; record the initial member and capital
   contribution.
6. **Open a business bank account** with the EIN and articles.
7. **Register with the locality** — Fairfax County requires a business licence
   (BPOL) for businesses with a definite place of business in the county; there may
   also be a local business, professional and occupational licence tax based on gross
   receipts.
8. **Set up accounting** (see §7) and connect Stripe to the entity's bank account.
9. **Buy insurance** before the first customer (§8).
10. **Put the entity's name** on the site's legal pages and in the Stripe/Vercel
    accounts.

---

## 3. Contracts you sign as the entity

| Counterparty | Contract | What to check |
| --- | --- | --- |
| **Stripe** | Services agreement + Restricted Businesses list | You stay merchant of record; you own tax and chargeback liability |
| **Supabase** | Terms + DPA | Region (Oregon), sub-processors, deletion on termination |
| **Vercel** | Terms + DPA | Deployment region, log retention, enterprise DPA if you need SCCs |
| **X** | Developer agreement + app review | Data use limits, deletion obligations, display requirements |
| **AI Gateway** | Terms + data-use terms | Whether prompts are retained or used for training |
| **Domain / email** | Registrar + mail provider | Recovery access, DMARC |

Every one of these is a place where the answer to "who is liable if this breaks" is
written down. [09](./09-operating-a-policy.md) §5 is the routine for keeping them
current.

---

## 4. Consumer contracts and the cancellation story

Subscription businesses attract a specific kind of regulation: **auto-renewal law**.
The recurring themes across US states and the EU:

| Requirement | What it looks like in the product |
| --- | --- |
| Clear pre-purchase disclosure of the recurring charge, interval, and how to cancel | Pricing section and checkout page, not just the terms |
| Affirmative consent to the recurring charge | A checkbox or button that says "Subscribe — $5/month, renews monthly" |
| Easy cancellation, as easy as sign-up | A Billing page with a working portal link, reachable in ≤3 clicks |
| Confirmation of cancellation | An email or in-app message, and a record |
| Notice before renewal (some states) | An email before the charge |
| No dark patterns | No "call us to cancel", no hidden toggles, no retention maze |

In the EU, distance contracts also carry a **14-day withdrawal right** for digital
services, which must be disclosed before purchase; it can be waived only with express
consent and acknowledgement that the service has begun. MarkVault's terms say fees are
non-refundable "except where the law requires otherwise" — accurate, but the
disclosure belongs at checkout, not in the terms.

The FTC's "click-to-cancel" rulemaking targets exactly the gap between "you can cancel
in the portal" and "cancellation is hard". The safe posture: make cancelling as easy
as subscribing, and keep a record.

---

## 5. Sales tax, VAT, and who actually owes it

| Question | Answer |
| --- | --- |
| Does Virginia tax SaaS? | Virginia taxes tangible personal property and certain prewritten software; treatment of pure SaaS has been inconsistent. **Check current Virginia Tax guidance** before collecting; do not rely on this paragraph |
| Do I owe tax where the customer is? | Only if you have **nexus** there. Economic nexus is typically $100,000 in sales or 200 transactions (Virginia's thresholds), and many states have similar rules |
| What if I sell to the EU? | B2C digital services are taxed where the consumer is; the OSS scheme lets you file one return, and there is a €10,000 threshold |
| What if I use a merchant of record? | Paddle or Lemon Squeezy become the seller of record and handle tax — at ~5% + fees instead of ~2.9% |
| What about the $5 price? | Decide now whether $5 is tax-inclusive (simplest for consumers) or exclusive |

Practical sequence: start with Stripe Tax (automatic calculation and registration
monitoring), register only where you cross a threshold, and keep the receipts. Filing
in 40 states because you read a blog post is a common and expensive mistake.

---

## 6. Accounting hygiene for a subscription business

| Item | Why |
| --- | --- |
| Monthly bookkeeping | A clean P&L is a prerequisite for taxes, insurance, and any future diligence |
| Separate accounts | The shield's foundation |
| Deferred revenue | A yearly plan paid up front is a liability until delivered; recognise monthly |
| COGS tracking | Hosting, model tokens, storage — this is your gross margin, the number that decides whether $5/month works |
| Stripe fee reconciliation | Fees are a real cost; reconcile payouts monthly |
| Contractor paperwork | W-9 before payment; 1099-NEC if ≥$600 in a year; IP assignment in the contract |
| Sales tax calendar | Registration, filing frequency, and remittance deadlines |
| Annual filings | Virginia registration fee; local BPOL renewal |

---

## 7. Owning the code and the brand

### Copyright in the code

- As the sole author, **you** own the code personally unless you assign it to the
  entity. That matters on a sale: an acquirer buys the entity and expects the IP to be
  inside it.
- Fix: a short **IP assignment agreement** from you (and every contractor) to the
  company, dated, signed, covering "all work product related to MarkVault".
- **Contractors**: US copyright law treats a contractor's work as theirs unless there
  is a written assignment or a genuine work-for-hire relationship. "Work for hire"
  does not automatically apply to independent contractors for software — get the
  assignment.
- **Open-source dependencies**: the licence obligations follow you. Copyleft licences
  (GPL/AGPL) can require source disclosure for a network service; permissive licences
  (MIT/Apache) require attribution. Run a licence scan before launch and keep the
  notices file.

### Trademark

| Step | Detail |
| --- | --- |
| Clear the name | USPTO TESS search, Virginia SCC name search, domain, common-law use |
| Register | USPTO intent-to-use (if not selling yet) or use-based; software is typically classes 9 and 42; fees per class |
| Use the symbols | ™ for an unregistered claim, ® only after registration |
| Monitor | Watch for confusingly similar marks; send a letter before it becomes generic |
| Brand assets | The name and logo in the repo are yours to licence, not to give away |

### DMCA safe harbour

Register a **designated agent** with the US Copyright Office (small fee, renewed every
three years) and publish the agent's contact details plus a takedown procedure. It
costs almost nothing and it is the difference between "we responded to a takedown" and
"we are a defendant". Relevant here because archived media is third-party material.

---

## 8. Insurance: what to actually buy

| Policy | Covers | Typical for a solo SaaS |
| --- | --- | --- |
| **General liability** | Bodily injury, property damage, some advertising injury | Cheap; often bundled |
| **Technology E&O / professional liability** | Failure of the software to perform, negligence claims, defence costs | **The important one.** Without it, a claim exceeds the entity's assets |
| **Cyber liability** | Breach response, notification, forensics, regulatory defence, ransomware | **The other important one** — your data is OAuth tokens |
| **Media liability** | Defamation, IP in content you publish | Marginal for this product |
| **D&O** | Claims against directors/officers | Only if you have investors or a board |
| **Workers' comp** | Employee injury | Required once you hire |

Two cautions: (1) policies have **retroactive dates** — coverage you buy after an
incident does not cover the incident; (2) a policy's exclusions are where the money
is, particularly "failure to maintain reasonable security", which is exactly the
claim you are buying insurance against.

---

## 9. Records to keep, and for how long

| Record | Retention | Why |
| --- | --- | --- |
| Articles, operating agreement, EIN letter | Forever | Entity existence |
| Board/member resolutions | Forever | Authority |
| Contracts and DPAs | Life + 7 years | Limitation periods |
| Tax returns and sales tax filings | 7 years | Audit window |
| Invoices / Stripe records | 7 years | Tax and chargebacks |
| IP assignments | Forever | Ownership chain |
| Privacy policy versions with dates | Forever | Proving what a user accepted |
| DSAR correspondence | 3 years minimum | Proof of compliance |
| Security incident records | 5+ years | Regulatory and insurance defence |

---

## 10. The annual calendar

| When | What |
| --- | --- |
| Anniversary month | Virginia LLC annual registration fee + agent/office update |
| January | W-9s for new contractors; 1099-NEC preparation |
| Quarterly | Estimated taxes (federal/state); sales tax filings where registered |
| Quarterly | Privacy/legal review: vendors, claims, policy accuracy ([09](./09-operating-a-policy.md)) |
| Annually | Insurance renewal; trademark monitoring; DMCA agent renewal (every 3 years) |
| Annually | Review Stripe pricing vs COGS (model tokens, storage, hosting) |
| On change | New vendor, new data field, new jurisdiction → policy and DPA review |

---

## 11. What "doing business properly" buys you

Not prestige — **optionality**:

- An acquirer can buy an entity with clean IP, assignable contracts, and a documented
  privacy posture, in weeks.
- A regulator's letter finds a name, an address, and a person who answers.
- A breach finds insurance, a runbook, and a record of what was where.
- A chargeback dispute finds terms the customer actually accepted, dated.

Each of those costs a few hours now and tens of thousands later.

Next: [08-platform-requirements.md](./08-platform-requirements.md).
