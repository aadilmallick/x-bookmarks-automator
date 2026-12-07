# 03 · Terms of Service Playbook

A section-by-section guide to writing terms for a consumer SaaS, with what each
section is *for* (so you can tell when it is missing), what MarkVault actually says,
and the mistakes that show up in review after review.

---

## 1. Who the document is for

| Audience | What they do with your terms | What they care about |
| --- | --- | --- |
| **Users** | Skim, click accept | "Can I cancel? Do you own my stuff?" |
| **A court** | Read one clause literally, years later | Assent, conspicuousness, ambiguity |
| **A regulator** | Compare the policy against your behaviour | Are the claims true? |
| **A platform** (X, Stripe, Google) | Check you exist and disclose basics | Contact address, refund policy, data handling |
| **An acquirer or investor** | Diligence the contract stack | Assignment, change of control, liability exposure |
| **Your own future self** | Try to remember what you promised | Specific, dated, versioned promises |

Write for the court and the regulator first. The user experience of a terms page is
"does this feel honest", and that is mostly about length, tone, and whether the
cancellation story matches the product.

---

## 2. The outline, and why each section exists

### 2.1 The service / what you are buying

*Purpose*: define the product boundary so features you never promised are not
breaches.

- Name the service and what it does in plain language.
- State what it is **not**: not affiliated with the platform it reads from; not
  professional advice; not a backup service.
- **Never promise an SLA, uptime percentage, or "never lose data"** unless you can
  measure and defend it. A promise is a warranty; a number is a promise with a
  target on it.
- MarkVault: §1, and the "not affiliated with X Corp" sentence, which is required in
  substance by X's developer terms ([08](./08-platform-requirements.md) §2).

### 2.2 Eligibility and accounts

*Purpose*: capacity and responsibility.

- Minimum age (13, matching the platform's own minimum) plus "old enough to consent
  where you live" (GDPR requires 16 in some member states, with a 13–16 range).
- One account per person; no credential sharing; you are responsible for activity
  under your account.
- State what happens on **account deletion** and how to request it.

### 2.3 Third-party accounts and OAuth

*Purpose*: describe the access you get, because it is the most sensitive thing the
product touches.

- What scopes you request and what they allow ("read-only: profile, posts,
  bookmarks").
- What you explicitly **cannot** do (post, DM, follow) — this doubles as a security
  claim, so it must be true in code.
- That the user must own or be authorised for the account.
- That the platform's own terms also apply.
- That disconnecting revokes access and deletes the token.

### 2.4 Plans, price, payment

*Purpose*: price certainty plus the consumer-law minimum.

| Must be stated | Why |
| --- | --- |
| What each plan includes and its caps | Avoids "unlimited" claims you throttle |
| Price, currency, billing interval | EU consumer law requires total price up front |
| **Automatic renewal** and how to stop it | Required in the US by state auto-renewal statutes (e.g. California's ARL) and in the EU by the Consumer Rights Directive; the FTC's "click to cancel" rule targets exactly this |
| Cancellation mechanics and effective date | "Cancel anytime in Billing; access until period end" |
| Refund policy | Stripe expects it to exist; EU/UK adds a 14-day withdrawal right for distance contracts |
| Taxes | Who bears them |
| Price-change notice | Pick 14 or 30 days and honour it |
| Failed-payment behaviour | Downgrade, not deletion |

The failure mode: a subscription that renews silently with no reminder and a
cancellation path buried two screens deep. That is the fact pattern behind
enforcement actions, not a drafting problem — fix the *product* flow.

### 2.5 User content and licence

Covered in [02](./02-contract-mechanics.md) §9. Key points: the user owns their
organisation; third-party posts remain theirs; the licence is limited, revocable on
deletion, and sublicensable only to processors.

### 2.6 Acceptable use

*Purpose*: define breach so termination is defensible, and shift risk from
platform-level abuse onto the abuser.

Write it as a short list of prohibited *outcomes*, not a list of technologies:

- illegal activity, infringement, platform-terms violations;
- mass collection or surveillance of other people's posts;
- republishing content without rights;
- probing, overloading, reverse-engineering, circumventing caps;
- malware, attacking others;
- reselling the service as a competing product.

Avoid: "we may terminate for any reason at any time" *alone*. It is usually legal
for a free service, but it removes the incentive to document abuse and reads badly
to a regulator. Pair discretion with examples.

### 2.7 AI features

*Purpose*: manage expectations about probabilistic output — the newest and most
under-drafted area.

- Output may be **wrong**; it is assistive, not professional advice.
- The user is responsible for reviewing output before relying on it.
- What you send to a model provider, and that it is disclosed in the privacy policy.
- That the user can turn it off, and what "off" means (no content leaves the app).
- Do **not** promise that AI will never mis-file data, and do not promise accuracy
  percentages you have not measured.

### 2.8 Intellectual property

Your name, interface, code. A personal, non-transferable licence to use the service.
No trademark licence. Keep it short; the real IP protection lives in
registration and contracts ([07](./07-entity-and-operations.md) §9).

### 2.9 Availability and changes

"Features may change or be removed." Add the goodwill clause: if you discontinue the
service, give notice and an export path. That sentence costs nothing now and prevents
the worst outcome later (users unable to retrieve their data).

### 2.10 Suspension and termination

Both directions. Users can leave; you can suspend for abuse, non-payment, or legal
requirement. Where reasonable, warning before termination, and an export window.

### 2.11 Disclaimers, liability, indemnity

See [02](./02-contract-mechanics.md) §5. Consumer version: conspicuous disclaimer,
consequential-damages exclusion, monetary cap, and a savings clause for what cannot
be limited. Skip customer indemnity unless you sell to businesses.

### 2.12 Changes to the terms

- Say how you notify (in-app banner, email, changelog page).
- Say when they take effect.
- Say that continued use is acceptance — and know that for a **material** change,
  silence is weak assent; for a price increase, affirmative consent is safer.
- Keep a public version history ([09](./09-operating-a-policy.md) §2).

### 2.13 Governing law, venue, contact

Name a real jurisdiction (yours), a real venue, and a real address a human reads.
For MarkVault: Commonwealth of Virginia, Fairfax County, `CONTACT_EMAIL`. Add the
mandatory-consumer-law carve-out.

---

## 3. Consumer vs business terms

| Dimension | B2C (MarkVault) | B2B |
| --- | --- | --- |
| Tone | Plain language, short sentences | Precise, capitalised defined terms |
| Liability cap | Small multiple of fees; must leave a real remedy | 12 months' fees typical; carve-outs negotiated |
| Indemnity | Omit or narrow | Mutual IP indemnity + customer indemnifies for their content |
| Arbitration | Optional; class action risk drives it | Common, with carve-outs |
| Unfair-terms exposure | High — courts and EU law police it | Low — sophisticated parties can agree to almost anything |
| Cancellation | Must be easy and visible | Contractual notice period |
| Data | GDPR/CCPA rights; deletion promised | DPA, SCCs, security addendum, audit rights |

Writing one document for both audiences is how you end up with terms that are too
harsh for consumers and too thin for enterprises. If B2B arrives, add a separate
DPA and an order form, keep the consumer terms consumer-shaped.

---

## 4. Twelve mistakes that recur

1. **Copying another company's terms.** Their product, their data flows, their
   entity, their jurisdiction. It reads as boilerplate and creates false claims
   about *your* system.
2. **Promising things you do not do.** "We never share data with third parties" plus
   Supabase, Stripe, and an AI Gateway. Deception, not just sloppiness.
3. **No assent mechanism.** Terms nobody accepted bind nobody
   ([02](./02-contract-mechanics.md) §2).
4. **Unilateral change with no notice.** Enforceable in theory for free services;
   invites the anger that turns into complaints and chargebacks.
5. **"We may modify these terms at any time without notice."** A regulator reads
   that as a signal that the terms are decorative.
6. **A liability cap that leaves a consumer with no remedy.** Unfair term in the EU;
   potentially unconscionable in the US.
7. **No refund/cancellation disclosure.** Stripe's own requirements plus consumer
   law.
8. **Burying the cancellation path.** Product problem, not drafting.
9. **Promising an SLA in marketing, disclaiming it in terms.** The marketing wins
   under FTC §5.
10. **Ages and children left undefined.** COPPA applies below 13 regardless of what
    your terms say.
11. **A missing "last updated" date or version history.** You cannot prove which
    terms applied.
12. **No contact route a human answers.** Required by platform reviews; also the
    difference between a complaint and a regulator complaint.

---

## 5. Checklist: is my terms page defensible?

Before you ship it, or before an app review:

- [ ] The document names the entity that operates the service (or at least a real
      contact route).
- [ ] A date and a version are visible, and prior versions are reachable.
- [ ] Assent is captured at sign-up and stored with a timestamp and version.
- [ ] Every product rule in the terms exists in the product (caps, refunds,
      cancellation, disconnection).
- [ ] The privacy policy and the terms do not contradict each other.
- [ ] The liability section is conspicuous and leaves a real remedy.
- [ ] Consumer-law carve-outs are present (mandatory local rights, withdrawal).
- [ ] The cancellation path takes fewer than three clicks from the dashboard.
- [ ] No sentence promises an outcome the code does not guarantee.
- [ ] The contact address is monitored, and someone knows what to do with a legal
      notice.

---

## 6. How MarkVault's terms map to this playbook

| Playbook section | MarkVault location | Note |
| --- | --- | --- |
| Service definition | §1 | Explicitly disclaims affiliation with X |
| Eligibility | §2 | 13+, one person |
| OAuth access | §3 | States read-only scopes and the "cannot post" guarantee |
| Plans and billing | §4 | $5/month, auto-renew, cancel in Billing, 14-day price notice |
| Content licence | §5 | Limited, purpose-bound, terminates with deletion |
| Acceptable use | §6 | Outcomes, not technologies |
| AI | §7 | "May be wrong", opt-out in Settings |
| IP | §8 | Personal right to use, no branding licence |
| Availability | §9 | Change rights + export window on discontinuation |
| Termination | §10 | Deletion by email; suspension for abuse |
| Disclaimers | §11 | AS IS, no completeness guarantee on archiving |
| Liability | §12 | Consequential excluded, $50/12-month cap, savings clause |
| Changes | §13 | Date at top, notice before material change |
| Governing law | §14 | Virginia + Fairfax County + consumer carve-out |

Known gaps, in priority order:

1. **No assent sentence on the sign-in screen** — see [02](./02-contract-mechanics.md) §2.
2. **No refund policy beyond "non-refundable except where law requires"** — an EU
   user has a 14-day withdrawal right that must be disclosed *before* purchase, not
   in the terms.
3. **Deletion is a request, not a button** — Settings → Delete account prepares a
   prefilled message carrying the account email and user id
   (`src/lib/deletion.ts`), which is compliant and removes the unattributable-request
   problem. The remaining gap is the erase itself: no route handler deletes a user,
   so a human still runs the sequence in
   [09](./09-operating-a-policy.md) §4.
4. **No version history** of the terms, so a dispute cannot be tied to the version
   the user accepted.

None of these block X's review. All four are cheaper to fix now than during an
incident.

Next: [04-privacy-policy-playbook.md](./04-privacy-policy-playbook.md).
