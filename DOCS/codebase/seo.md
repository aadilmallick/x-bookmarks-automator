# SEO, AEO, and the OpenAEO skill

How the public surface of MarkVault describes itself to search engines and to the
assistants that answer "what should I use for X bookmarks". Everything here is
about the four public routes (`/`, `/pricing`, `/terms`, `/privacy`) plus the
metadata files around them; the authenticated app is deliberately invisible to
crawlers.

Read this when you touch: page metadata, the OG cards, `robots.txt`, the sitemap,
`llms.txt`, structured data, or any price that appears in copy.

---

## 1. The baseline, measured

Measured on 2026-12-07 against production (`https://x-bookmarks-automator.vercel.app`)
with OpenAEO's site checker:

```bash
python3 -I .agents/skills/openaeo/scripts/site_check.py x-bookmarks-automator.vercel.app --crawl 12
```

| Finding | Before | After (verified locally) |
| --- | --- | --- |
| `robots.txt` | 404 | `src/app/robots.ts` — wildcard + explicit AI crawlers, sitemap pointer |
| `/sitemap.xml` | missing | `src/app/sitemap.ts` — four real pages with `lastmod` |
| Canonical tags | none anywhere | `/`, `/pricing`, `/terms`, `/privacy` each declare their own |
| JSON-LD | none | `Organization` + `WebSite` site-wide, `SoftwareApplication` on `/` and `/pricing` |
| `/llms.txt` | 404 | `src/app/llms.txt/route.ts` — facts, pricing, links, "what it is not" |
| `/pricing` | 404 (price was buried mid-homepage) | `src/app/pricing/page.tsx` |
| Open Graph image | none | `app/opengraph-image.tsx` + `app/pricing/opengraph-image.tsx`, 1200×630 PNG |
| Favicon | none served by the app | `src/app/icon.svg` |
| AI crawler access | 200 for all of GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Googlebot | unchanged, now stated in policy rather than implied |

The same checker also confirmed something worth keeping: Vercel does not block
AI crawlers, and the homepage is fully server-rendered (1,527 characters of text in
the raw HTML), so nothing important depends on JavaScript running.

---

## 2. Metadata model

One module, `src/lib/seo.ts`, holds every string that a crawler quotes: the name,
the description, the keyword list, the feature list, the prices, and the origin.
`src/app/layout.tsx` turns it into the root `<Metadata>`; route files add only what
is page-specific.

| Concern | Where | Why |
| --- | --- | --- |
| `metadataBase` | `layout.tsx` → `siteUrl()` | Relative `og:url`, canonical and image paths become absolute |
| Title | `layout.tsx` (`default` + `%s · MarkVault` template) | `Pricing · MarkVault`, `Privacy Policy · MarkVault` without restating the brand |
| Description | `SITE_DESCRIPTION` | Same sentence in `<meta>`, OG, and JSON-LD — no drift between what Google reads and what an assistant reads |
| Canonicals | per public page (`alternates.canonical`) | Deliberately **not** in the layout: a page that forgot to override it would claim to be the homepage |
| `robots` | `layout.tsx` + `robots.ts` | `index, follow`, large image previews, no snippet limit; the crawl rules live in the file |
| Keywords | `SITE_KEYWORDS` | Weak for Google, still read by Bing and some assistants; also documents the positioning the copy targets |
| `twitter:card` | `layout.tsx` | `summary_large_image`; X falls back to `og:image`, so the root does not generate a second card |

`siteUrl()` is not `appUrl()`. `appUrl()` throws in production when
`NEXT_PUBLIC_APP_URL` is missing, which is correct for OAuth and Stripe return
URLs but would break `next build`, because `sitemap.ts` and `robots.ts` are
evaluated at build time. `siteUrl()` falls back to the current production origin
instead, so a canonical tag can never fail a deploy.

---

## 3. The Open Graph cards

Generated at build with `next/og` (Satori → PNG). No headless browser, no font
download, no image hosting. Both routes are static (`○`) in `next build`.

| File | Route | Card |
| --- | --- | --- |
| `src/app/opengraph-image.tsx` | `/opengraph-image` | "Your X bookmarks, finally usable." — inherited by `/terms` and `/privacy` |
| `src/app/pricing/opengraph-image.tsx` | `/pricing/opengraph-image` | "Free to start. $5 a month." |

Shared renderer: `src/lib/og.tsx` — 1200×630, dark gradient (`#0b0c10 → #1c1f38`),
brand accent `#8b8cf8`, one headline, one line of proof, one footer of facts.

Constraints that bite when you edit them:

- **Flexbox only.** Satori implements a subset of CSS: no grid, no `position:
  absolute` stacking you would rely on in the browser, and multi-child `<div>`s
  need an explicit `display: flex`.
- **No CSS variables.** The palette is copied from `globals.css` as literals.
  Changing a brand token means changing `src/lib/og.tsx` too.
- **No images.** The cards are pure type, which is why they stay crisp at the
  ~300px width most feeds render. A screenshot of the workspace would need an
  asset in the repo and would be unreadable at that size.
- **Line breaks are manual.** `lines: []` is one `<div>` per line, so a longer
  headline wraps by editing the array, not by CSS.

Preview without deploying:

```bash
curl -s -o /tmp/og.png -w '%{http_code} %{content_type}\n' http://localhost:3000/opengraph-image
file /tmp/og.png   # PNG image data, 1200 x 630
```

---

## 4. Structured data

`src/components/structured-data.tsx` emits one `application/ld+json` script per
graph and escapes `<` so a description can never close the tag early.

| Node | `@id` | Rendered by | Purpose |
| --- | --- | --- | --- |
| `Organization` | `${base}/#organization` | `layout.tsx` | Brand, logo, support email |
| `WebSite` | `${base}/#website` | `layout.tsx` | Site identity, language, publisher reference |
| `SoftwareApplication` | `${base}/#software` | `/`, `/pricing` | Category, feature list, and two `Offer` nodes with the real prices |

The `offers` are the part most likely to be quoted by an assistant answering
"how much does MarkVault cost": `Free` at `0 USD` and `Pro` at `5.00 USD` per
month, both pointing at `/pricing`. They mirror:

1. `src/lib/seo.ts` → `softwareApplicationSchema()`
2. `src/app/pricing/page.tsx` → the two plan cards
3. `src/app/terms/page.tsx` §4 → the binding plan description

Change the price in one place and you have two lies on the site plus a wrong
answer in every assistant that cached the schema. `tests/unit/seo.test.ts` pins
the numbers so a careless edit fails CI.

Deliberately **not** included: `FAQPage` (Google retired FAQ rich results for
commercial sites, so it is markup with no upside), `AggregateRating` (there are
no reviews; inventing them is a manual-action risk), and `SearchAction` (there is
no public search to point at).

---

## 5. Crawl policy

`src/app/robots.ts` is a three-line adapter over `robotsConfig()` in
`src/lib/seo.ts`, so the lists are unit tested.

```
User-Agent: *
Allow: /
Disallow: /api/ /auth/ /login /dashboard /settings /billing
```

The AI crawlers named in `AI_CRAWLERS` get an identical rule block — an explicit
decision, not a wildcard inheritance:

- **Allowed on purpose:** `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`,
  `Claude-User`, `Claude-SearchBot`, `PerplexityBot`, `Perplexity-User`,
  `Google-Extended`, `Applebot-Extended`, `CCBot`, `meta-externalagent`,
  `MistralAI-User`, `DuckAssistBot`, `Amazonbot`.
- **Reasoning:** an assistant that cannot fetch `/pricing` cannot cite it, and
  distribution for a $5 consumer SaaS is being *named* in an answer. Blocking
  training crawlers is a defensible choice for a publisher with proprietary text;
  here it costs reach and protects nothing that is not already public.
- **What stays closed:** the API and every authenticated page. Those are the
  routes with personal data in them; a crawler that ignores `Disallow` still hits
  RLS and gets `[]`.

If you ever want the opposite policy (opt out of training, keep answering), move
`GPTBot`, `Google-Extended` and `CCBot` into a second rule with `disallow: "/"`
and leave the `*-SearchBot` agents allowed. That is the only edit needed.

---

## 6. Sitemap, `llms.txt`, and the pricing page

**Sitemap** (`src/app/sitemap.ts`): four entries with `lastmod` set at build time.
`/terms` and `/privacy` are `priority: 0.3` because they should be *found*, not
competed for. Authenticated routes are absent by design — `tests/unit/seo.test.ts`
asserts that.

**`llms.txt`** (`src/app/llms.txt/route.ts`, content in `llmsTxt()`): the file an
assistant reads to get facts instead of parsing marketing copy. It contains the
one-line description, the feature list, both prices, links to the four pages, an
explicit "what it is not" section (not affiliated with X, read-only scopes, no
ad trackers, no card for the free plan), and the support address from
`CONTACT_EMAIL`. Static, cacheable, and unit tested against the same price
constants as the schema.

**`/pricing`**: a real page rather than a scroll position. The AEO checker treats
`/pricing` as the canonical place a buyer question resolves, and a 404 there was
the single largest structural gap. The page restates the plan limits from terms
§4, answers the three questions that block sign-up (X password, deleted posts,
export/leave), and links to the binding documents.

---

## 7. Verifying a change

```bash
bun run typecheck && bun run lint && bun run test && bun run build
```

`next build` is the real gate for this area: it renders the OG cards and prints
each metadata route. Expect `○` (static) for `/robots.txt`, `/sitemap.xml`,
`/llms.txt`, `/opengraph-image`, `/pricing/opengraph-image`, `/icon.svg`, and `ƒ`
for `/pricing` (it reads the session to swap the CTA).

Against a running dev server:

```bash
curl -s http://localhost:3000/robots.txt
curl -s http://localhost:3000/sitemap.xml
curl -s http://localhost:3000/llms.txt
curl -s http://localhost:3000/ | grep -oE 'rel="canonical"[^>]*|property="og:image[^>]*|ld\+json'
curl -s -o /tmp/og.png -w '%{content_type}\n' http://localhost:3000/opengraph-image
```

In development the canonicals and sitemap entries point at
`http://localhost:3000`; that is `siteUrl()` working, not a bug. Production
resolves `NEXT_PUBLIC_APP_URL`.

---

## 8. Known gaps

Ordered by what would move the needle, not by effort:

1. **The hostname is `x-bookmarks-automator.vercel.app`.** Every canonical, `@id`
   and OG card inherits it. Assistants and Google both treat a `*.vercel.app`
   subdomain as a project, not a product, and the name describes the repo rather
   than the thing. A custom domain (`markvault.app` or similar) is a
   `NEXT_PUBLIC_APP_URL` change plus the two console updates in
   [operations.md §3](./operations.md#32-swapping-the-public-origin).
2. **No page answers a comparison question.** "MarkVault vs. native X bookmarks",
   "best Twitter bookmark manager", "how to export X bookmarks" are the queries
   the category is decided on, and only `/` and `/pricing` exist to answer them.
   The OpenAEO playbooks in `.agents/skills/openaeo/knowledge/playbooks/` describe
   the shapes that tend to get cited (`comparison-and-alternatives-pages.md`,
   `buyer-question-answer-pages.md`). Adding them is a content decision, not a
   code one, and it needs someone to write honest, specific pages.
3. **No third-party presence.** Nothing cites MarkVault: no listicle, no Reddit
   thread, no directory profile. Structured data cannot fix a cold-start
   reputation problem; the AEO knowledge base is blunt about this
   (`third-party-lists-and-listicles.md`).
4. **No analytics or Search Console.** There is no way to see which queries
   arrive, so every claim about SEO here is structural, not measured. The privacy
   policy promises no advertising or analytics trackers, so adding one is a policy
   change first.
5. **Cards are typographic only.** Fine for feeds, but a screenshot or a diagram
   of the three-pane workspace would be more convincing on a link preview. It
   needs a static asset and a readable crop at 300px.
6. **One language.** `inLanguage: en-US` everywhere and no `hreflang`; correct for
   now, wrong the moment the UI is translated.

---

## 9. The OpenAEO skill

Vendored at `.agents/skills/openaeo/` from
[wespreadjam/openaeo](https://github.com/wespreadjam/openaeo) (MIT). Provenance,
upstream commit and update procedure: `.agents/skills/openaeo/SOURCE.md`.

What it is: a one-pass AEO audit — build 20-30 buyer questions, collect answers per
engine, score mention vs citation vs recommendation, check the site, rank fixes.
The prose is the method; `scripts/site_check.py` and `scripts/score_answers.py`
are standard-library Python.

```bash
# technical checks against any host
python3 -I .agents/skills/openaeo/scripts/site_check.py x-bookmarks-automator.vercel.app --crawl 40

# the scripts' own tests
python3 -I .agents/skills/openaeo/scripts/tests/test_scripts.py
```

Audit output goes to `aeo/` (gitignored): `brand.json`, `prompts.md`,
`site-check.json`, `report.md`, `fixes/`. Nothing in `aeo/` is committed, and
nothing it reports should be pasted into the product docs without being checked —
answers are samples of what an engine said on one day, not measurements.

The fixes from the 2026-12-07 run are what this document describes; the parts that
need a human (a domain, comparison pages, outreach) are in §8.
