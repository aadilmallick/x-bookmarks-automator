# 08 · Platform Requirements

Platforms are the fastest-moving regulators a small app faces, and the only ones that
can end the product in an afternoon. This file lists what each reviewer actually
checks, and where MarkVault stands.

---

## 1. Why platform terms bind harder than law

| Regulator | Instrument | Remedy | Speed |
| --- | --- | --- | --- |
| State AG | Statute | Fines, consent decree | Months to years |
| FTC | Act §5 | Order, penalties | Months to years |
| **X** | Developer agreement + app review | Revoke API access | Immediate |
| **Stripe** | Services agreement | Freeze payouts, close the account | Days |
| **Google** | OAuth verification / API terms | Block sign-in | Days |
| **Apple** | App Review guidelines | Reject or remove the app | Days |

You accepted every one of these contracts by clicking. They are enforceable as
contracts, and the remedy is operational, not financial — which makes them more
urgent than any statute you are below the threshold for.

---

## 2. X (Twitter) API: what app review looks like

X's developer terms and review process change periodically; treat the list below as
the shape of the review rather than a current checklist, and read the developer portal
for the authoritative version.

### 2.1 The application itself

| Item | What reviewers look for |
| --- | --- |
| App name and description | Consistent with the website; no impersonation of X |
| Website / callback URLs | Reachable, HTTPS in production, matching the OAuth redirect exactly |
| Use case description | Concrete: "a personal archive of the user's own bookmarks, with AI-assisted folder/tag suggestions" |
| **Terms of Service URL** | Public, reachable, and about *this* app |
| **Privacy Policy URL** | Public, reachable, describes what X data is accessed, how it is stored, who else sees it, and how to revoke |
| Demo video | A screen recording of the real flow, sign-in to result |
| Scopes requested | The minimum needed, each justified |

### 2.2 The rules that shape the product, not just the paperwork

| Rule (in substance) | What it means for the code |
| --- | --- |
| Access only the data the user authorised | Read-only scopes; no DM access; no acting on the account |
| Do not redistribute or sell X data | No public feeds, no export of other people's data to third parties |
| Respect deletion and revocation | When a user deletes a post or revokes access, the app should stop displaying and should not re-fetch |
| Attribute content to X and the author | Show the author and a link back; do not strip attribution |
| Do not use X data to train models without permission | Relevant to the AI pipeline: prompts are inference-only, and the privacy policy says so |
| Do not mimic X's UI or use its marks | Branding discipline |
| Display requirements | Cards show author, text, and a link to the original; no suppression of the source |

### 2.3 Where MarkVault stands

| Requirement | Status |
| --- | --- |
| Public `/terms` | Added (`src/app/terms/page.tsx`) |
| Public `/privacy` with X-specific detail | Added (`src/app/privacy/page.tsx` §3–§4) |
| Contact address a human reads | `CONTACT_EMAIL` (set in `.env`/Vercel; published on both legal pages) |
| Read-only scopes | Yes — `tweet.read`, `users.read`, `bookmark.read`, `offline.access` |
| Revocation on disconnect | Yes — `DELETE /api/x/connections/:id` revokes at X, then deletes the token |
| Attribution | Author handle shown on every card; link back to the post |
| **Deletion propagation** | **Not implemented.** Deleting a post on X does not remove the archived copy or its media. The terms and the marketing ("survives the delete") deliberately frame the archive as the product, but X's terms expect deletion to flow through. Decide the posture: either propagate deletions on the next sync, or state explicitly in the privacy policy that archived copies persist until the user deletes them |
| Demo video for review | Not made yet |

The deletion question is the substantive one. Two defensible answers:

1. **Propagate**: on sync, detect 404s and mark the bookmark deleted (keep the user's
   tags, drop the text/media).
2. **Disclose and honour user deletion**: keep the copy, but say so plainly in the
   privacy policy and give the user one-click deletion of a bookmark and its media.

Option 2 is what the product currently implies. If X asks, "the user's own archive,
deletable by the user, disclosed in the privacy policy" is a coherent answer — but it
must *be* disclosed, which it currently is not in those words.

---

## 3. Stripe: onboarding, risk, and the pages it requires

| Requirement | Detail |
| --- | --- |
| Business verification | Legal entity name, EIN, address, website, product description, bank account |
| Website must show | Product description, pricing, **terms**, **privacy policy**, **refund/cancellation policy**, contact information |
| Statement descriptor | What the customer sees on the card statement; must resemble the brand |
| Restricted businesses | Read the list before launch; a mismatch is an account closure, not a warning |
| Accurate MCC / product codes | Affects risk scoring |
| Test → live checklist | Live keys, live price, live webhook endpoint, real card test, receipt email |
| Disputes | Respond within the network deadline with evidence — the ToS acceptance record is the evidence |

Stripe's "risk review" is an underwriting decision, not a compliance checklist. Two
things make it easy: a clear product, and a website that looks like it belongs to a
business (contact page, policies, consistent branding).

**Where MarkVault stands:** terms and privacy exist; pricing is on the landing page;
cancellation is documented in terms §4 and is self-serve through the Billing portal. A
dedicated `/refunds` page is not strictly required but makes the review trivial — a
short section in the terms is enough if it is discoverable.

---

## 4. Google and GitHub OAuth

| Requirement | Detail |
| --- | --- |
| Brand verification | App name, logo, and domain must match; "MarkVault" on `x-bookmarks-automator.vercel.app` is a mismatch reviewers notice |
| Privacy policy URL | Required for verification; must be on the same domain as the app |
| Scope justification | Basic profile/email needs no verification; anything sensitive does |
| Demo video | Required for sensitive scopes |
| GitHub OAuth | Similar: app name, description, callback URL, and honest scopes |

If you keep only `email` and `profile` scopes, verification is usually a same-day
process and needs nothing beyond a reachable policy URL.

---

## 5. App stores, if you ever wrap this in a mobile app

| Requirement | Consequence |
| --- | --- |
| Privacy "nutrition label" | Declared categories must match the policy |
| **In-app account deletion** | Required for any app that lets users create an account (Apple 5.1.1(v)) — MarkVault currently deletes by email |
| Data collection disclosure | Third-party SDKs count |
| Login with Apple | If you offer other social logins in an iOS app, you must offer Apple's |
| Payment rules | Digital subscriptions must use in-app purchase on iOS unless an exception applies |

This is the single biggest reason to prefer a responsive web app while the product is
young.

---

## 6. The reviewer's route through your site

A reviewer (human or automated) does roughly this. It is worth walking it yourself
before submitting.

1. **Open the store listing's website URL.** Does it load over HTTPS without a login?
2. **Look for links named Terms, Privacy, or Legal.** One click, not a footer dropdown
   inside a modal.
3. **Open the policy.** Is it dated? Does it name the app? Does it mention the
   platform's data specifically, or is it a generic template?
4. **Check the contact.** Is there an address, and does the domain in the email match
   the site (or at least look plausible)?
5. **Try the OAuth flow.** Does the redirect URI match exactly? Does a declined
   consent produce a clear error rather than a crash?
6. **Look for the pricing and cancellation story.** Is it findable in two clicks?
7. **Read the app description against the product.** Any claim without a matching
   feature is a rejection reason.

MarkVault passes 1–4 after this change, and 5–7 already. The gap is the demo video (4
in X's list) and the entity/address question if you ever register a real business.

---

## 7. Checklist before submitting to X

- [ ] `/terms` and `/privacy` are live on the **production** domain (not just preview).
- [ ] Both are reachable without signing in.
- [ ] The contact address in the policy is one you actually monitor.
- [ ] The privacy policy says which X data is read and which scopes are requested.
- [ ] The privacy policy says how to revoke access, and that revocation deletes the
      token.
- [ ] The policy describes archived media and how a user deletes it.
- [ ] The policy either describes deletion propagation or explicitly states that
      archived copies persist until user deletion.
- [ ] The app description in the developer portal matches the site's description.
- [ ] OAuth redirect URIs are registered exactly, in both the console and the env.
- [ ] A demo video shows the real flow end to end.
- [ ] Nothing in the marketing implies posting, DMs, or account automation.

Next: [09-operating-a-policy.md](./09-operating-a-policy.md).
