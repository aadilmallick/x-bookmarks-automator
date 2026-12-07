# 10 · Case Law

The decisions that explain *why* the drafting advice in the other files is what it is.
Each entry gives the holding, the lesson, and what it means for an app like MarkVault.

> Citations are for orientation. Read the opinion (courtlistener.com) before relying on
> any of them for a real decision; later cases distinguish earlier ones constantly.

---

## 1. Assent: the cases behind "make them click"

| Case | Holding | Lesson |
| --- | --- | --- |
| **ProCD, Inc. v. Zeidenberg**, 86 F.3d 1447 (7th Cir. 1996) | Terms inside a software box were enforceable because the buyer could have returned the product after reading them | A real chance to reject is the functional equivalent of a signature |
| **Specht v. Netscape**, 306 F.3d 17 (2d Cir. 2002) | A licence agreement that scrolled off-screen, below the download button, was not accepted; no reasonable person would have seen it | Placement decides. "Available somewhere on the page" is not notice |
| **Register.com v. Verio**, 356 F.3d 393 (2d Cir. 2004) | Terms displayed on every query page, plus repeated use with knowledge, did bind — even without a click | Repeated use with actual notice can substitute for a click |
| **Nguyen v. Barnes & Noble**, 763 F.3d 1171 (9th Cir. 2014) | A browsewrap link in the corner did not bind; the user had no actual or constructive notice | Browsewrap is unenforceable unless notice is unavoidable |
| **In re Zappos.com**, 893 F.3d 1195 (9th Cir. 2018) | Zappos' browsewrap terms did not bind millions of users, so the arbitration clause did not apply to the data-breach class action | A browsewrap failure does not just lose one case; it forfeits your dispute-resolution strategy for the whole user base |
| **Meyer v. Uber Techs.**, 868 F.3d 66 (1st Cir. 2017) | "By creating an account, you agree" with a hyperlink to the terms, presented prominently, was sufficient notice | Sign-in wrap works when it is conspicuous |
| **Fteja v. Facebook**, 841 F. Supp. 2d 829 (S.D.N.Y. 2012) | A "Sign Up" button next to a terms notice bound the user | The canonical clickwrap result |

**For MarkVault:** the current sign-in screen has neither a checkbox nor a notice
sentence, so binding a user to the terms relies on the footer links — the *Specht* and
*Nguyen* fact pattern. Adding one line plus two links under the sign-in buttons moves
this into *Meyer* territory at nearly zero cost in UX
([03](./03-terms-of-service-playbook.md) §2.1, [02](./02-contract-mechanics.md) §2).

---

## 2. Arbitration and class actions

| Case | Holding | Lesson |
| --- | --- | --- |
| **AT&T Mobility LLC v. Concepcion**, 563 U.S. 333 (2011) | The FAA preempts state rules refusing to enforce class-action waivers in arbitration agreements | A class waiver in arbitration is enforceable even where state law dislikes it |
| **Epic Systems Corp. v. Lewis**, 584 U.S. 497 (2018) | Class and collective action waivers in employment arbitration are enforceable | The same logic extends broadly |
| **Carnival Cruise Lines v. Shute**, 499 U.S. 585 (1991) | A forum-selection clause in a form passenger ticket was enforceable | Forum selection in standard terms is generally respected — for consumers in US courts |
| **Brussels I Regulation (EU) 1215/2012**, Arts. 17–19 | A consumer may sue, and be sued, in their own member state despite a choice-of-court clause | The reason consumer terms need a mandatory-rights carve-out |

**For MarkVault:** no arbitration clause today, which means class actions remain
possible. That is the correct trade-off at this size: arbitration costs real money per
dispute and is itself litigated when drafted badly. Add it with counsel when the user
base makes a class action plausible.

---

## 3. Data security and the FTC

| Case | Holding | Lesson |
| --- | --- | --- |
| **FTC v. Wyndham Worldwide**, 799 F.3d 236 (3d Cir. 2015) | The FTC has authority under §5 to regulate data security as an unfair practice | There is no need for a privacy statute for the FTC to act on poor security |
| **LabMD, Inc. v. FTC**, 894 F.3d 1221 (11th Cir. 2018) | An FTC order must be specific enough to be enforceable; a vague "reasonable security" mandate was unenforceable | Orders are written as concrete programmes — expect that if you are ever in one |
| **FTC v. Facebook** (2019) | $5B penalty and a 20-year order, largely for violating a prior consent order | The penalty is for breaking a promise; the promise came from a policy and an order |
| **FTC, In re Epic Games** (2022) | $275M for COPPA violations and dark-pattern default settings, plus a ban on unfair defaults | UI defaults are a legal surface: a pre-checked toggle can be the violation |

**For MarkVault:** the policy's security claims (AES-256-GCM, RLS, revoked grants) are
§5 exposure if they stop being true. The AI toggle being genuinely off — 403 on every
route — is the same kind of claim.

---

## 4. Scraping, access, and the CFAA

| Case | Holding | Lesson |
| --- | --- | --- |
| **Van Buren v. United States**, 593 U.S. 374 (2021) | "Exceeds authorized access" under the CFAA means accessing areas off-limits, not misusing data one is allowed to see | Improper purpose is not a CFAA violation; contract claims are the real risk |
| **hiQ Labs v. LinkedIn**, 31 F.4th 1180 (9th Cir. 2022) | Scraping public data likely does not violate the CFAA, but LinkedIn's user agreement claims survived to trial | Public data + breach of contract is the actual battleground |
| **Meta v. Bright Data** (N.D. Cal. 2024) | Scraping logged-out public data did not breach Meta's terms, because the terms bound only logged-in users | Platform terms bind only the people who accepted them — which is why assent matters so much |
| **Craigslist v. 3Taps** (N.D. Cal. 2013) | Using a platform after being told to stop can constitute trespass to chattels | "Stop" letters have teeth; so do cease-and-desist responses |

**For MarkVault:** you are on the *authorised* side of this line — a user grants a
token, and the API serves their own data. That is why OAuth is strategically important:
it converts a scraping problem into a consent problem. Do not add a feature that reads
data without a user's token; that is the line every one of these cases is about.

---

## 5. Platform terms as contracts

| Case | Holding | Lesson |
| --- | --- | --- |
| **hiQ** (above) | A user agreement is enforceable against a party who accepted it | Your own users' acceptance of *your* terms is equally the point |
| **X Corp. v. Bright Data** (N.D. Cal. 2024) | X's claims against a scraper largely failed; X later amended its terms | Terms can be rewritten to close a gap, and the platform is the one who writes them |

**For MarkVault:** X's developer agreement is a contract you accepted. Its enforcement
mechanism is revocation, not damages, which makes its terms effectively self-executing.
[08](./08-platform-requirements.md) is the practical form of this.

---

## 6. Copyright and archiving

| Case | Holding | Lesson |
| --- | --- | --- |
| **Perfect 10 v. Amazon**, 508 F.3d 1146 (9th Cir. 2007) | Linking and framing hosted content is not direct infringement under the "server test" | Where the bytes live determines who is liable |
| **Authors Guild v. Google**, 804 F.3d 202 (2d Cir. 2015) | Snippet view and full-text scanning of books was fair use: transformative purpose, limited output | Indexing plus limited display leans toward fair use |
| **Google LLC v. Oracle America**, 593 U.S. 1 (2021) | Reimplementing Java's declaring code was fair use in context | Interoperability and transformative purpose matter |
| **Andy Warhol Foundation v. Goldsmith**, 598 U.S. 508 (2023) | The first fair-use factor focuses on the *specific use's* purpose and character; a commercial substitute for the original weighs against fair use | "It is art" does not transform it. Commercial reuse of a whole work is the hardest case |

**For MarkVault:** storing a *copy* of media the user already saved, for the user's own
private archive, is a different (and stronger) position than publishing it. The fair-use
case weakens the moment the archive becomes shareable, public, or a distribution
channel. It also weakens with scale and with advertising — the Warhol factor is about
the use, not the tool.

The practical rule: **private retrieval of what the user already had is defensible;
public redistribution is not.** Keep the bucket private, the URLs signed, and the
export in the user's hands.

---

## 7. Consumer protection and dark patterns

| Case / action | Holding | Lesson |
| --- | --- | --- |
| **FTC Policy Statement on Deception** (1983) | A representation or omission likely to mislead a reasonable consumer, material to their decision, is deceptive | The test is the *net impression*, not the fine print |
| **FTC v. Epic Games** (2022) | Unfair default settings and a cancellation flow that hid the button were part of the violation | Cancellation UX is regulated, not just reviewed |
| **FTC "click-to-cancel" rulemaking** (2024 onward) | Requires cancellation as easy as sign-up for negative-option subscriptions | The direction is unambiguous regardless of the rule's final form |
| **FTC v. Wyndham** (above) | Unfairness covers security failures | "We had no policy saying we had to encrypt" is not a defence |

**For MarkVault:** the pricing claim "Free plan: 1 account, 100 saves. Pro is
$5/month" must match `PLAN_LIMITS` in `src/lib/plan.ts`, and the cancellation path in
Billing must actually work. Those are the two facts a complaint would start from.

---

## 8. Children's data

| Case | Holding | Lesson |
| --- | --- | --- |
| **United States v. Epic Games** (2022) | COPPA violations via default voice/chat settings and collection without parental consent; $275M | Defaults collect data even when nobody chooses to |
| **FTC v. YouTube/Google** (2019) | $170M for collecting children's data while claiming the platform was for 13+ | A stated age gate does not protect you if the product is actually for children |

**For MarkVault:** X requires 13+, the terms require 13+, and the policy says a
discovered child account is deleted. That is coherent and, importantly, the marketing
does not target minors. Do not add a "for students" pitch without revisiting this.

---

## 9. What the cases collectively say

1. **Assent is a design problem.** Placement, timing, and conspicuousness decide
   enforceability. A footer link is not notice.
2. **The failure is systemic.** A browsewrap defect does not lose one dispute; it
   removes arbitration, forum selection, and liability limits for the entire user base
   (*Zappos*).
3. **Promises are enforceable behaviour.** Policy and marketing statements are the
   facts a regulator measures your code against (*Wyndham*, Epic). The code is the
   evidence.
4. **Consent beats scraping.** Every access case is about whether permission existed.
   OAuth is the architectural answer.
5. **Private retrieval ≠ public distribution.** The copyright cases turn on the use,
   not the technology (*Warhol*, *Authors Guild*).
6. **Defaults are decisions.** A pre-checked box, an auto-enabled feature, a hidden
   cancel button: each is a legal position (Epic).
7. **Enforcement mechanism predicts cost.** FTC orders and AG actions are programmes;
   class actions are money; platform revocation is existence.

---

## 10. Reading list

- **Contracts**: *Farnsworth on Contracts* (treatise, library scale);
  *Contracts* in a nutshell for orientation.
- **Privacy**: Solove & Schwartz, *Information Privacy Law*; the FTC's business
  guidance pages; the ICO's guidance for plain-language GDPR.
- **IP**: *Copyright* by Gorman; the Copyright Office's Circular 1 and fair-use index.
- **Business**: *Venture Deals* (Feld & Mendelson) for term-sheet vocabulary;
  Virginia SCC's business entity guides for filings.
- **Case text**: courtlistener.com, and the FTC's press releases for the fact patterns
  behind its orders — often more instructive than the opinions.

Back to the index: [README.md](./README.md).
