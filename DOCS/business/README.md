# Business & Legal Foundations

A from-scratch course on the law and business machinery behind a commercial app
like MarkVault: what a contract actually is, what a privacy policy has to say
and why, what the jargon in a vendor DPA means, and what you have to register,
insure, and file before strangers can pay you $5 a month.

Read in order the first time. Each file is written to be read without a legal
background and ends with the questions a lawyer would ask, so you can tell when
you actually need one.

> **What this is, and is not.** These documents are education, not legal advice,
> and they are not a substitute for counsel admitted in your jurisdiction. They
> describe how the law generally works, where the real rules live (statutes,
> regulations, cases) so you can read the source yourself, and how the MarkVault
> codebase happens to satisfy or miss each idea today. Laws also change: the
> Virginia Consumer Data Protection Act was amended after it took effect, and
> several state privacy statutes have been amended every year since 2023. Verify
> a citation before you rely on it in a filing, a policy, or a negotiation.

---

## 1. The reading path

| Level | Files | What you will be able to do afterwards |
| --- | --- | --- |
| **Foundations** | [01-legal-foundations.md](./01-legal-foundations.md), [02-contract-mechanics.md](./02-contract-mechanics.md) | Explain why a website can bind a stranger with a checkbox, which parts of a contract do the work, and what makes a clause unenforceable. |
| **The two documents** | [03-terms-of-service-playbook.md](./03-terms-of-service-playbook.md), [04-privacy-policy-playbook.md](./04-privacy-policy-playbook.md) | Write, audit, and update the two documents every app store and payment processor demands, section by section. |
| **The legal map** | [05-privacy-law-map.md](./05-privacy-law-map.md) | Decide which privacy statutes actually apply to a US-based SaaS, what each one requires, and where you are exempt. |
| **Vocabulary** | [06-legal-jargon.md](./06-legal-jargon.md) | Read a 30-page vendor agreement or an investor's term sheet without losing the plot. |
| **Running a business** | [07-entity-and-operations.md](./07-entity-and-operations.md) | Pick an entity, protect the liability shield, handle sales tax and subscriptions, own your IP, and know what to file and insure. |
| **Selling through platforms** | [08-platform-requirements.md](./08-platform-requirements.md) | Pass X's app review, Stripe's onboarding and risk review, and Google's OAuth verification. |
| **Operating the program** | [09-operating-a-policy.md](./09-operating-a-policy.md) | Keep policies true as the code changes, run a DSAR, respond to a breach, and know when to pay a lawyer. |
| **Advanced** | [10-case-law.md](./10-case-law.md) | Cite the decisions that decided whether clickwrap binds, when scraping is allowed, and how the FTC treats your security promises. |

---

## 2. Why this matters for *this* app

MarkVault is not a toy website. It holds OAuth refresh tokens for other people's X
accounts, stores copies of third-party posts and media, sends text to a model
provider, and charges money through Stripe. That combination is exactly the set of
facts that turns a boilerplate policy into a liability:

| What the app does | The legal question it raises | Where it is covered |
| --- | --- | --- |
| Reads bookmarks with a user's token | Data access scope, purpose limitation, X's developer terms | [04](./04-privacy-policy-playbook.md) §5, [05](./05-privacy-law-map.md) §4, [08](./08-platform-requirements.md) §2 |
| Copies images/video into private storage | Copyright, retention, storage of third-party works | [02](./02-contract-mechanics.md) §9, [10](./10-case-law.md) §6 |
| Sends post text to an AI Gateway | Processor disclosure, international transfer, "no training" claims | [04](./04-privacy-policy-playbook.md) §7 |
| Charges $5/month by card | Consumer contract law, auto-renewal, refunds, sales tax, chargebacks | [03](./03-terms-of-service-playbook.md) §6, [07](./07-entity-and-operations.md) §6 |
| Publishes a policy with specific promises | FTC Act §5 deception if the code does something else | [09](./09-operating-a-policy.md) §2 |
| Promises deletion "within 30 days" | Data-subject rights, retention schedules, backup reality | [04](./04-privacy-policy-playbook.md) §9, [09](./09-operating-a-policy.md) §4 |

The through-line: **a policy is a factual claim about your system.** The code is the
evidence. Every document in this folder eventually comes back to that, and
[09-operating-a-policy.md](./09-operating-a-policy.md) is the maintenance routine
that keeps the claim and the evidence in sync.

---

## 3. The three documents a commercial app needs on day one

| Document | What it is legally | Who requires it |
| --- | --- | --- |
| **Terms of Service** (ToS, "terms of use", EULA) | A contract: the rules of the relationship, the limits on your liability, and the forum where disputes go | Nobody legally requires one; every serious operator has one because it caps risk. Stripe's terms require you to disclose refund/cancellation policy somewhere. |
| **Privacy Policy** | A *notice*, not a negotiation: what you collect, why, who else sees it, how long, and how to make you stop | Required in practice by X's developer terms, Stripe, Google OAuth verification, the VCDPA (§59.1-578), GDPR Arts. 13–14, and 20+ US state statutes. |
| **Refund / cancellation policy** | Part of the contract; in the EU, part of mandatory consumer law | Stripe expects it; EU/UK consumer law requires pre-contract disclosure of withdrawal rights. |

MarkVault's three live at `/terms`, `/privacy`, and the cancellation language inside
the terms (§4) plus the Billing screen, which is the operative path a user actually
takes.

---

## 4. A note on how to read the rest of this folder

Three habits worth building now:

1. **Separate the four layers.** Statute (a legislature wrote it) → regulation (an
   agency interpreted it) → case law (a court applied it) → contract (you wrote
   it). A terms clause cannot override a statute; a statute does not answer every
   question; a case only binds courts below it in the same hierarchy.
2. **Look for the element test.** Most legal rules are a list of elements that
   must all be true ("to form a contract: offer, acceptance, consideration,
   intent, capacity"). When someone says "that clause is unenforceable", they
   usually mean one element failed.
3. **Ask who enforces it and what the remedy is.** A privacy statute enforced only
   by a state attorney general with a 30-day cure period is a different risk from
   a contract clause a plaintiff's lawyer can use in a class action. The
   enforcement mechanism predicts the actual cost far better than the wording
   does.

---

## 5. Fast glossary for the rest of the folder

Full version in [06-legal-jargon.md](./06-legal-jargon.md).

| Term | One line |
| --- | --- |
| Person (legal) | An entity that can hold rights and be sued: a human, or a company. |
| Contract | A promise the law will enforce, formed by offer + acceptance + consideration. |
| Breach | Failing to do what a contract requires. |
| Tort | A civil wrong independent of any contract (negligence, trespass). |
| Statute | A law passed by a legislature. |
| Regulation | A rule made by an agency under authority a statute delegated. |
| Jurisdiction | (1) A court's power to hear a case; (2) a geographic legal system. |
| Venue | Which specific court inside a jurisdiction hears it. |
| Liability | Legal responsibility to pay or perform. |
| Damages | Money a court awards. |
| Indemnity | A promise to cover someone else's loss. |
| Warranty | A promise about a fact or quality of the thing delivered. |
| Disclaimer | A statement refusing to promise something. |
| Controller | Whoever decides why and how personal data is processed. |
| Processor | Whoever processes it on the controller's instructions. |
| Personal data | Information linked or reasonably linkable to a person. |
| DSAR | Data subject access request — a person asking what you hold. |
