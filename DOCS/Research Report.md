  
Let's plan the structure of our response so it is crystal clear, practical, accurate, and comprehensive:

> 1. **Architecture Blueprint (Fully Hosted Next.js 16 \+ Supabase \+ Vercel AI Gateway \+ Zod \+ Stripe)**  
   * **Unit Economics & Multi-Account X OAuth Strategy** (explaining the 2026 X pay-per-use API costs \[\$0.001 Owned Read vs \$0.005/read, 3M app cap\], why dual-mode OAuth—Central Platform PKCE default \+ BYO User Client ID/Secret—is the cleanest solution, and how to make a \$5/month subscription profitable).  
   * **System Topology & Stack** (Next.js 16 App Router with proxy.ts, Supabase Auth/Postgres/Storage, Node.js AES-256-GCM token vaulting instead of deprecated pgsodium, Vercel AI SDK v6 generateText \+ Output.object \+ Zod \+ AI Gateway).  
   * **Database Schema & RLS** (exact tables: profiles, subscriptions, stripe\_events, x\_connections, x\_connection\_secrets, folders, tags, bookmarks, bookmark\_tags, ai\_jobs — with RLS and getClaims()/getUser() split).  
   * **API Routes & Core Flows** (X OAuth 2.0 PKCE \+ token rotation, incremental bookmark sync \+ media archival to Supabase Storage, AI auto-categorization/auto-tagging with Zod, full Folder/Tag CRUD, and the 3 Stripe routes: POST /api/stripe/checkout, POST /api/stripe/portal, POST /api/stripe/webhook with raw req.text() & idempotency).  
   * **Delightful Differentiating Features** (Multi-account switcher \+ unified view, Smart Auto-Inbox triage, "Saved From Deletion" local media/quote archive, AI Smart Rules & Bulk Re-org, Read-It-Later link enrichment & semantic/hybrid search, Cmd+K palette \+ 1-9 folder hotkeys, Markdown/Obsidian/JSON export).  
> 2. **Developer Tooling: Skills & MCP Servers Setup**  
   * Exact install commands & .mcp.json starter (zero citations inside code blocks\!).  
   * Covers obra/superpowers, playwright-mcp, chrome-devtools-mcp, next-devtools-mcp, modern-web-guidance \+ vercel-react-best-practices \+ web-design-guidelines, Supabase MCP \+ supabase-postgres-best-practices, Stripe MCP \+ stripe agent setup / skills.  
> 3. **One-Shot Build Prompt**  
   * A comprehensive, copy-paste-ready engineering prompt specifying every exact requirement, schema, route, AI SDK v6 pattern (generateText \+ Output.object), Stripe webhook/portal/checkout contract, dual X OAuth strategy, security guardrails, and UI polish.  
> 4. **AGENTS.md (SDLC Verification & Testing Playbook)**  
   * Ready-to-drop-in AGENTS.md explaining how an AI coding agent should progress through Brainstorming \-\> Planning \-\> Implementation \-\> Database & Security Audit \-\> Browser & Runtime Verification \-\> Billing Verification \-\> Pre-Merge Review using superpowers, next-devtools-mcp, playwright, chrome-devtools-mcp, modern-web-guidance, Supabase MCP, and Stripe MCP.

Let's double check there are NO citations inside any code blocks (\`\`\`) in the final response. Every \[cite: ...\] will sit strictly in prose outside of fenced code blocks.  
Let's review all claims carefully to make sure there are zero mistakes:

* generateText \+ Output.object({ schema }) in AI SDK 6 (with generateObject deprecated)1.  
* ai \+ @ai-sdk/react \+ zod packages3.  
* Next.js 16 uses proxy.ts with @supabase/ssr; getClaims() for fast JWT verification in proxy.ts, getUser() for fresh user lookups; never trust getSession() on the server4.  
* pgsodium is pending deprecation on Supabase; use app-layer AES-256-GCM (or Supabase Vault restricted strictly to server-side secret-key access)8.  
* X OAuth 2.0 PKCE scopes: tweet.read users.read bookmark.read offline.access, token endpoint https\://api.x.com/2/oauth2/token, user ID resolved via GET /2/users/me, bookmarks fetched via GET /2/users/{id}/bookmarks?max\_results=100\&pagination\_token=...12.  
* X API 2026 pricing: pay-per-use credits (\$0.001/Owned Read when authenticated user owns app, \$0.005/general post read, 3M reads/month cap on pay-per-use before Enterprise)13.  
* Stripe Next.js App Router webhook: runtime \= "nodejs", await req.text(), stripe.webhooks.constructEvent, idempotency table, return 500 on transient failures so Stripe retries, stripe.billingPortal.sessions.create for portal16.  
* Stripe MCP cutoff: stopped accepting full-access / untagged restricted keys from Oct 31, 2026 \-\> use OAuth (/mcp) or Agent-tagged restricted keys18.

Everything is verified and rock solid. Let's write out a crisp, actionable, zero-mistake response\!Adapting the self-hosted design into a hosted SaaS requires adjusting three critical areas for late-2026 platform realities: **X API pay-per-use unit economics**, **Next.js 16 \+ Supabase security patterns**, and **Vercel AI SDK v6 structured output**.

## **1\. Architecture Blueprint**

### **A. Tech Stack**

* **Framework:** Next.js 16 (App Router, TypeScript, Tailwind CSS, shadcn/ui) using proxy.ts for session token refreshing5.  
* **Backend & Infrastructure (Supabase):**  
  * **Supabase Auth:** Email/magic link \+ Google/GitHub sign-in using @supabase/ssr.  
  * **Supabase Postgres \+ pgvector:** Relational tables, full-text search (tsvector), and vector similarity search, protected by Row Level Security (RLS) on every table10.  
  * **Supabase Storage:** Private buckets (bookmark-media and doc-exports) archiving tweet images/videos and AI-generated Markdown briefs, served via short-lived signed URLs.  
* **AI Layer:** Vercel **AI SDK v6** (ai, @ai-sdk/react) \+ **Vercel AI Gateway** \+ **Zod**1. In AI SDK v6, generateObject and streamObject are deprecated; structured outputs use generateText / streamText with output: Output.object({ schema })1. AI Gateway routes "provider/model" strings across providers with one key, automatic fallback, and zero token markup21.  
* **Billing:** **Stripe** (stripe Node SDK) with a \$5/month subscription tier via Checkout Sessions, Customer Billing Portal, and an idempotent Webhook handler16.

### **B. Multi-Account X OAuth Strategy & \$5/Month Cost Economics**

Since February 2026, X replaced flat API subscriptions with pay-per-use credits and a **3,000,000 post-read cap per billing cycle** across an app before requiring Enterprise pricing14. General post reads cost **\$0.005/resource**, while **Owned Reads** cost **\$0.001/bookmark** when the authenticated user owns the X app13.  
Because a single user syncing 5,000 bookmarks through a central app could consume $5–$25 in API credits and eat into your 3M global app cap, implement a **Dual-Mode OAuth 2.0 PKCE Architecture** using the exact same state machine:

> 1. **Default Mode (Platform OAuth App — 1-Click UX):** Users click "Connect X Account" and authorize your central X App using OAuth 2.0 PKCE (https\://x.com/i/oauth2/authorize \-\> POST https\://api.x.com/2/oauth2/token) with scopes tweet.read users.read bookmark.read offline.access12. Without offline.access, X will not issue a refresh token12. To protect your \$5/month margin (after Stripe's \~2.9% \+ \$0.30 fee and hosting/AI), cap central-app syncs (e.g., initial sync up to 800 recent bookmarks plus incremental daily syncs deduplicated per 24-hour UTC window)25.  
> 2. **Power Mode (BYO X Client ID & Secret — Unlimited/Self-Billed):** In the "Add X Account" modal, include an *"Advanced: Use your own X Developer App"* toggle where the user pastes their own client\_id and client\_secret from console.x.com26. Your backend runs the identical OAuth 2.0 PKCE flow against their credentials. This routes API charges (\$0.001/bookmark Owned Read) and rate limits to *their* X account and keeps heavy users off your 3M app cap13. (Bonus: also support JSON import from the Chrome extension as a \$0 backfill for bookmarks older than X's \~800-bookmark API horizon25.)

### **C. Security & Token Vaulting**

* **Do NOT use pgsodium:** Supabase has marked pgsodium as pending deprecation8. Instead, encrypt every access\_token, refresh\_token, and user-supplied client\_secret in Node.js using **AES-256-GCM** (TOKEN\_ENCRYPTION\_KEY in server env) before persisting to a dedicated x\_connection\_secrets table that has **RLS enabled with zero client policies** (accessible only via server-side Supabase secret key)10.  
* **Never trust getSession() on the server:** In proxy.ts, refresh tokens via supabase.auth.getClaims() (fast local WebCrypto \+ JWKS check on asymmetric JWTs)5. Inside Route Handlers and Server Actions, validate identity with supabase.auth.getUser() before mutating billing, X connections, folders, or bookmarks5.  
* **Prompt Injection Guardrail:** Wrap scraped tweet text and linked URLs in explicit untrusted-data delimiters inside AI prompts so malicious tweet content cannot steer tool calls28.

### **D. Core Database Schema (Supabase Postgres \+ pgvector)**

| Table | Key Columns & Purpose |
| :---- | :---- |
| profiles | id (uuid PK \-\> auth.users), email, stripe\_customer\_id, subscription\_status, subscription\_tier, current\_period\_end |
| stripe\_events | event\_id (text PK), type, processed\_at (enforces webhook idempotency)17 |
| x\_connections | id, user\_id, x\_user\_id (numeric string), x\_username, display\_name, avatar\_url, auth\_mode ('platform' \| 'byo'), byo\_client\_id, last\_synced\_at, sync\_cursor, status |
| x\_connection\_secrets | connection\_id (PK \-\> x\_connections), encrypted\_access\_token, encrypted\_refresh\_token, encrypted\_byo\_client\_secret, expires\_at (server-only access) |
| folders | id, user\_id, connection\_id (nullable \= global or account-scoped), parent\_id (nullable for nesting), name, slug, color, icon, ai\_description (helps AI match existing folders) |
| tags | id, user\_id, name, slug, color |
| bookmarks | id, user\_id, connection\_id, x\_tweet\_id, author\_handle, author\_name, full\_text, external\_urls (jsonb), media\_paths (jsonb \-\> Supabase Storage), tweet\_created\_at, bookmarked\_at, folder\_id, eisenhower\_quadrant, ai\_summary, ai\_confidence, is\_read, is\_archived, embedding vector(1536), fts tsvector (unique on (connection\_id, x\_tweet\_id)) |
| bookmark\_tags | bookmark\_id, tag\_id (composite PK, join table for full M:N CRUD) |

### **E. Stripe Billing Contract (\$5/Month Subscription)**

> 1. POST /api/stripe/checkout: Authenticates user via getUser(), reuses or creates stripe\_customer\_id (preventing duplicate Stripe customers per email)17, and creates a mode: 'subscription' Checkout Session with client\_reference\_id: user.id and subscription\_data.metadata: { userId: user.id }17.  
> 2. POST /api/stripe/portal: Authenticates user, fetches stripe\_customer\_id, calls stripe.billingPortal.sessions.create({ customer, return\_url }), and returns { url }16.  
> 3. POST /api/stripe/webhook: Exports export const runtime \= "nodejs", reads raw bytes via await req.text(), verifies signature with stripe.webhooks.constructEvent(body, sig, STRIPE\_WEBHOOK\_SECRET)17, deduplicates via stripe\_events, handles checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.paid, and invoice.payment\_failed17, and returns HTTP 500 (rolling back the dedupe row) on DB errors so Stripe retries17. Never grant Pro access on the /billing/success redirect page—only via webhook17.

### **F. Features That Will Make Users Love It**

* **Account-Scoped & Unified Views:** Switch seamlessly between individual X accounts in the left rail (each showing its @handle, avatar, sync status, and bookmark count) or toggle "All Accounts" for cross-account search.  
* **Smart AI Triage Inbox:** New bookmarks land in Inbox and trigger batched AI SDK v6 calls (Output.object) that match *existing* user folders first (using folders.ai\_description) before suggesting new ones, apply 2–4 normalized tags, write a 1-line summary, and optionally suggest an Eisenhower quadrant (do\_now, schedule, delegate, archive).  
* **Full Folder & Tag CRUD \+ Drag-and-Drop:** Nested folders, color/emoji badges, inline tag pills, bulk multi-select move/tag/delete, merge-duplicate-tags tool, and keyboard shortcuts (1–9 for top folders, t to tag, e to archive, Cmd/Ctrl+K command palette).  
* **Deleted-Tweet & Media Shield:** Automatically downloads attached images/video thumbnails to Supabase Storage during sync so saves stay intact even if the original author deletes their post25.  
* **Domain & Link Vault View:** Since posts with external links are bookmarked \~5x more often than linkless posts13, include a dedicated "Saved Links" filter grouped by domain (github.com, youtube.com, Substack, arXiv).  
* **AI Reading Briefs & Export:** Generate a clean Markdown study guide or weekly digest from any folder/selection via streamText, save it to Supabase Storage, or export any folder to Obsidian Markdown (with YAML frontmatter), JSON, or CSV13.

## **2\. Recommended Skills & MCP Servers**

Install these vendor-maintained skills and MCP servers before running the build so your coding agent has live schema inspection, Stripe test-mode tooling, Next.js 16 diagnostics, and real browser verification.

### **A. Skills Installation**

* **Superpowers (SDLC workflow: brainstorming \-\> planning \-\> TDD \-\> subagents \-\> review):**  
  * Claude Code: /plugin install superpowers@claude-plugins-official33  
  * Cursor: /add-plugin superpowers33  
  * Codex CLI/App: /plugins \-\> search superpowers \-\> Install Plugin33  
* **Frontend, Modern Web & Database Skills:**  
  Bash  
  \# Vercel React/Next.js 70 performance rules & UI/UX audit rules  
  npx skills add vercel-labs/agent-skills \--skill vercel-react-best-practices  
  npx skills add vercel-labs/agent-skills \--skill web-design-guidelines

  \# Supabase SDK & Postgres performance/RLS best practices  
  npx skills add supabase/agent-skills \--skill supabase  
  npx skills add supabase/agent-skills \--skill supabase-postgres-best-practices

  \# Stripe official agent skills (or run: stripe agent setup)  
  npx skills add https\://docs.stripe.com

* **Modern Web Guidance Scanner (Browser-native feature audit):** Run npx modern-web-guidance@latest legacy-scan to spot bloated UI dependencies replaceable with native \<dialog\> or Popover APIs36.

### **B. MCP Servers Setup**

* **Claude Code CLI Setup:**  
  Bash  
  \# 1\. Next.js 16 runtime MCP (live errors, routes, logs from /\_next/mcp)  
  claude mcp add next-js-devtools \-- npx \-y next-devtools-mcp@latest

  \# 2\. Playwright MCP (accessibility-snapshot E2E testing)  
  claude mcp add playwright \-- npx \-y @playwright/mcp@latest

  \# 3\. Chrome DevTools MCP (DOM, network, console, performance inspection)  
  claude mcp add chrome-devtools \-- npx \-y chrome-devtools-mcp@latest

  \# 4\. Supabase Remote MCP (point at DEV project, start read\_only=true; run /mcp to OAuth)  
  claude mcp add \--scope project \--transport http supabase \\  
    "https\://mcp.supabase.com/mcp?project\_ref=YOUR\_DEV\_PROJECT\_REF\&read\_only=true"

  \# 5\. Stripe Remote MCP (run /mcp to OAuth; full-access secret keys deprecated Oct 31, 2026\)  
  claude mcp add \--transport http stripe https\://mcp.stripe.com/

* **Project .mcp.json (for Cursor / Claude Code team sharing — never commit secrets):**  
  JSON  
  {  
    "mcpServers": {  
      "next-devtools": {  
        "command": "npx",  
        "args": \["-y", "next-devtools-mcp@latest"\],  
        "env": { "NEXT\_TELEMETRY\_DISABLED": "1" }  
      },  
      "playwright": {  
        "command": "npx",  
        "args": \["-y", "@playwright/mcp@latest", "--isolated"\]  
      },  
      "chrome-devtools": {  
        "command": "npx",  
        "args": \["-y", "chrome-devtools-mcp@latest"\]  
      },  
      "supabase": {  
        "type": "http",  
        "url": "https\://mcp.supabase.com/mcp?project\_ref=YOUR\_DEV\_PROJECT\_REF\&read\_only=true"  
      },  
      "stripe": {  
        "type": "http",  
        "url": "https\://mcp.stripe.com/"  
      }  
    }  
  }

## **3\. One-Shot Build Prompt**

Copy and paste the prompt below into Claude Code, Cursor, or Codex after initializing your Next.js \+ Supabase \+ Stripe project:  
You are building **MarkVault**, a production-ready, multi-tenant SaaS web application for organizing, auto-categorizing, searching, and exporting X (Twitter) bookmarks across multiple connected X accounts.  
Follow the obra/superpowers methodology (brainstorm edge cases briefly \-\> write an implementation plan \-\> execute with TDD and verification). Apply vercel-react-best-practices, web-design-guidelines, supabase-postgres-best-practices, and Stripe best practices throughout.

### **1\. Tech Stack & Environment**

* **Framework:** Next.js 16 (App Router, TypeScript strict mode, Tailwind CSS v4, shadcn/ui, Lucide icons). Use proxy.ts (NOT middleware.ts) for @supabase/ssr session refreshing.  
* **Database, Auth & Storage:** Supabase (@supabase/supabase-js, @supabase/ssr). Use supabase.auth.getClaims() in proxy.ts and supabase.auth.getUser() inside all Route Handlers, Server Actions, and Data Access Layer functions. Never trust getSession() on the server.  
* **AI Layer:** Vercel AI SDK v6 (ai, @ai-sdk/react) \+ Vercel AI Gateway ("provider/model" string configurable via AI\_GATEWAY\_MODEL) \+ zod. IMPORTANT: Use generateText / streamText with output: Output.object({ schema }) — do NOT use deprecated generateObject or streamObject.  
* **Billing:** Stripe Node SDK (stripe) for a \$5/month Pro subscription (STRIPE\_PRICE\_ID).  
* **Required Env Vars (document in .env.example):**  
  NEXT\_PUBLIC\_APP\_URL, NEXT\_PUBLIC\_SUPABASE\_URL, NEXT\_PUBLIC\_SUPABASE\_PUBLISHABLE\_KEY, SUPABASE\_SECRET\_KEY, TOKEN\_ENCRYPTION\_KEY (32-byte hex for AES-256-GCM), X\_PLATFORM\_CLIENT\_ID, X\_PLATFORM\_CLIENT\_SECRET, AI\_GATEWAY\_API\_KEY (optional when deployed on Vercel OIDC), AI\_GATEWAY\_MODEL, STRIPE\_SECRET\_KEY, STRIPE\_WEBHOOK\_SECRET, STRIPE\_PRICE\_ID.

### **2\. Security & Encryption Requirements**

* Do NOT use pgsodium (pending deprecation). Write a tested Node.js crypto helper (src/lib/crypto.ts) using AES-256-GCM (TOKEN\_ENCRYPTION\_KEY) to encrypt/decrypt access\_token, refresh\_token, and user-provided byo\_client\_secret.  
* Store secrets in x\_connection\_secrets with RLS enabled and ZERO client-facing RLS policies (read/write only via server-side Supabase secret key).  
* Enable RLS on every public table (profiles, x\_connections, folders, tags, bookmarks, bookmark\_tags, stripe\_events) restricting rows to auth.uid() \= user\_id.  
* Create private Supabase Storage buckets bookmark-media and doc-exports with user-scoped folder RLS ((storage.foldername(name))\[1\] \= auth.uid()::text).

### **3\. Database Schema & Migrations (supabase/migrations/)**

Create clean SQL migrations for:

* profiles: id (FK auth.users), email, stripe\_customer\_id, subscription\_status ('free' \| 'active' \| 'past\_due' \| 'canceled'), subscription\_tier ('free' \| 'pro'), current\_period\_end, created\_at. Auto-create via trigger on auth.users insert.  
* stripe\_events: event\_id text primary key, event\_type text, processed\_at timestamptz default now().  
* x\_connections: id uuid pk, user\_id, x\_user\_id text, x\_username text, display\_name text, avatar\_url text, auth\_mode text ('platform' \| 'byo'), byo\_client\_id text nullable, last\_synced\_at timestamptz, sync\_cursor text nullable, sync\_status text, last\_error text, unique(user\_id, x\_user\_id).  
* x\_connection\_secrets: connection\_id uuid pk references x\_connections on delete cascade, encrypted\_access\_token text, encrypted\_refresh\_token text, encrypted\_byo\_client\_secret text nullable, token\_expires\_at timestamptz.  
* folders: id uuid pk, user\_id, connection\_id uuid nullable (null \= cross-account folder, set \= account-scoped), parent\_id uuid nullable references folders, name text, slug text, color text, icon text, ai\_description text, sort\_order int.  
* tags: id uuid pk, user\_id, name text, slug text, color text, unique(user\_id, slug).  
* bookmarks: id uuid pk, user\_id, connection\_id uuid references x\_connections on delete cascade, x\_tweet\_id text, author\_handle text, author\_name text, author\_avatar text, full\_text text, external\_urls jsonb default '\[\]', media\_items jsonb default '\[\]' (includes archived Supabase Storage paths), tweet\_created\_at timestamptz, bookmarked\_order int, folder\_id uuid nullable references folders on delete set null, eisenhower\_quadrant text nullable, ai\_summary text, is\_read boolean default false, is\_archived boolean default false, \`fts tsvector generated always as (to\_tsvector('english', coalesce(full\_text,'') \|

\| ' ' \|  
\| coalesce(author\_handle,'') \|  
\| ' ' \|  
\| coalesce(ai\_summary,''))) stored, unique(connection\_id, x\_tweet\_id). Add GIN index on ftsand B-tree indexes on(user\_id, connection\_id), (folder\_id)\`.

* bookmark\_tags: bookmark\_id uuid references bookmarks on delete cascade, tag\_id uuid references tags on delete cascade, primary key(bookmark\_id, tag\_id).

### **4\. Multi-Account X OAuth 2.0 PKCE & Sync Engine**

Build both authentication modes behind one unified OAuth PKCE module (src/lib/x-oauth.ts):

* **Mode 1 (Platform Default):** Uses X\_PLATFORM\_CLIENT\_ID & X\_PLATFORM\_CLIENT\_SECRET.  
* **Mode 2 (BYO Client ID & Secret):** User submits their own clientId and clientSecret via a modal form (POST /api/x/connections/byo/init), encrypted and stored in short-lived HTTP-only signed cookie state during the OAuth handshake, then persisted encrypted in x\_connection\_secrets upon callback.  
* **Endpoints:**  
  * GET /api/x/oauth/start?mode=platform\|byo \-\> generates PKCE code\_verifier \+ S256 code\_challenge \+ state, sets secure HTTP-only cookie, redirects to https\://x.com/i/oauth2/authorize with scopes tweet.read users.read bookmark.read offline.access.  
  * GET /api/x/oauth/callback \-\> exchanges code at https\://api.x.com/2/oauth2/token, resolves numeric user ID via GET https\://api.x.com/2/users/me?user.fields=id,name,username,profile\_image\_url, encrypts & stores tokens, and creates/updates x\_connections.  
  * Automatic token refresh helper: refreshes via refresh\_token before expiry and always persists the rotated refresh\_token returned by X.  
  * POST /api/x/connections/\[id\]/sync \-\> checks active Pro subscription (or free-tier limit: 1 X connection / 100 bookmarks), paginates GET https\://api.x.com/2/users/{x\_user\_id}/bookmarks?max\_results=100\&expansions=author\_id,attachments.media\_keys\&tweet.fields=created\_at,entities,public\_metrics\&user.fields=name,username,profile\_image\_url\&media.fields=url,preview\_image\_url,type using pagination\_token, stops incrementally when reaching already-stored x\_tweet\_ids (unless full=true), downloads media thumbnails to Supabase Storage (bookmark-media), and upserts bookmarks.  
  * DELETE /api/x/connections/\[id\] \-\> revokes token at https\://api.x.com/2/oauth2/revoke (best effort) and deletes connection.  
  * Also support POST /api/bookmarks/import accepting exported X JSON files so users can backfill older bookmarks beyond X API limits for \$0.

### **5\. AI Auto-Categorization, Auto-Tagging & Reading Briefs (AI SDK v6 \+ Zod)**

* Implement POST /api/ai/categorize accepting { bookmarkIds: string\[\] } (processed in chunks of 10–15).  
* Verify active subscription (subscription\_status \=== 'active'), fetch user's existing folders (id, name, ai\_description) and tags (name), wrap tweet texts inside \<untrusted\_tweet\_content\> delimiters instructing the model to treat them strictly as data.  
* Call generateText with output: Output.object({ schema }) where the Zod schema requires per bookmark: bookmarkId, existingFolderId (nullable), suggestedNewFolder (nullable { name, description, color }), tags (array of 2–4 normalized lowercase kebab-case strings), eisenhowerQuadrant ('do\_now' \| 'schedule' \| 'delegate' \| 'archive'), and summary (1 concise sentence). Wrap result.output access in try/catch for AI\_NoOutputGeneratedError.  
* Upsert newly created folders/tags safely (deduping by slug), assign folder\_id, insert bookmark\_tags, and return updated records.  
* Implement POST /api/ai/brief using streamText to synthesize a Markdown study guide or actionable brief from a folder or selected bookmarks, with a "Save to Docs" button storing the .md file in Supabase Storage (doc-exports).

### **6\. Full CRUD & Delightful UX**

* **Layout:** Crisp 3-pane SaaS workspace (light \+ dark mode):  
  * **Left Rail:** Account Switcher ("All Accounts" \+ each connected @handle with avatar, sync button, and \+ Connect X Account modal offering both 1-click OAuth and BYO Client ID/Secret), Smart Views (Inbox, Saved Links, Unread, Eisenhower Matrix, Saved Briefs), and **Folders Tree** with full CRUD (create, rename, color/icon picker, ai\_description edit, delete) \+ **Tags List** with full CRUD (create, rename, merge, delete).  
  * **Main Stage:** Filterable Tweet Card Grid / List view with instant full-text search, account badge, domain pills for external links, inline archived media, folder/tag picker dropdowns, multi-select floating action bar (Bulk AI Auto-Organize, Move to Folder, Add/Remove Tags, Generate Brief, Export JSON/CSV/Markdown).  
  * **Keyboard & Command UX:** Cmd/Ctrl+K command palette for instant jump/search/triage, plus 1–9 hotkeys to file focused cards into top folders.  
* **Folder & Tag APIs:** Full REST/Server-Action CRUD (GET/POST /api/folders, PATCH/DELETE /api/folders/\[id\], GET/POST /api/tags, PATCH/DELETE /api/tags/\[id\], PATCH /api/bookmarks/bulk).

### **7\. Stripe \$5/Month Subscription Routes (src/app/api/stripe/...)**

* POST /api/stripe/checkout/route.ts: Requires authenticated user, reuses or creates Stripe Customer, creates Checkout Session (mode: "subscription", line\_items: \[{ price: process.env.STRIPE\_PRICE\_ID, quantity: 1 }\], client\_reference\_id, subscription\_data.metadata.userId), returns { url }.  
* POST /api/stripe/portal/route.ts: Requires authenticated user, reads stripe\_customer\_id, calls stripe.billingPortal.sessions.create({ customer, return\_url }), returns { url }.  
* POST /api/stripe/webhook/route.ts: export const runtime \= "nodejs". Reads const rawBody \= await req.text(), verifies stripe.webhooks.constructEvent, inserts into stripe\_events for idempotency (ignoring duplicate event IDs with HTTP 200), handles checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment\_failed to sync profiles.subscription\_status and subscription\_tier. On unexpected DB error, delete the stripe\_events row and return HTTP 500 so Stripe retries.  
* Create /billing settings UI showing Free vs. Pro (\$5/mo) status, "Upgrade for \$5/mo" button, and "Manage Billing" Customer Portal button.

### **8\. Deliverables**

> 1. Complete working Next.js codebase \+ Supabase SQL migrations \+ unit/integration tests (Vitest) \+ E2E smoke tests (Playwright).  
> 2. An AGENTS.md file at repo root defining the SDLC verification workflow.  
> 3. Verify zero TypeScript errors, zero Next.js runtime errors via next-devtools-mcp, passing unit/E2E tests, and clean RLS/security checks before finishing.

## **4\. AGENTS.md (SDLC Lifecycle, Verification & Testing Playbook)**

Save this file at the root of your repository as AGENTS.md so any coding agent (Claude Code, Cursor, Codex) automatically enforces your verification pipeline:

# **AGENTS.md — MarkVault Engineering & SDLC Verification Playbook**

## **1\. Core Engineering Rules**

* **Method:** Follow the obra/superpowers lifecycle on every feature or bugfix:  
  1. brainstorming — Confirm requirements, edge cases, and security boundaries before coding.  
  2. writing-plans — Break changes into small, testable tasks with explicit verification steps.  
  3. test-driven-development — Write failing unit/integration tests first (Vitest) for encryption, OAuth PKCE state, Zod schemas, and Stripe webhook handlers.  
  4. systematic-debugging — On any failure, inspect root cause via MCP logs before patching.  
  5. requesting-code-review — Audit diff against security, performance, and UI rules before completion.  
* **Architecture Invariants (Never Violate):**  
  * Use proxy.ts (Next.js 16\) for @supabase/ssr session refresh. Use getClaims() in proxy.ts and getUser() in Route Handlers/Server Actions. Never trust getSession() server-side.  
  * Never use pgsodium. Encrypt all X tokens and BYO client secrets with AES-256-GCM (src/lib/crypto.ts) into x\_connection\_secrets.  
  * AI SDK v6 only: use generateText / streamText with output: Output.object({ schema }). Never use deprecated generateObject / streamObject.  
  * Stripe webhook (src/app/api/stripe/webhook/route.ts) must set runtime \= "nodejs", read raw bytes via await req.text(), verify via constructEvent, and remain idempotent via stripe\_events.

## **2\. SDLC Tooling & MCP Usage by Phase**

### **Phase 1: Database Schema & RLS Verification (Supabase MCP \+ supabase-postgres-best-practices)**

* Before writing migrations, consult supabase-postgres-best-practices for indexing, connection handling, and RLS policy design.  
* Connect **Supabase MCP** strictly to the **development** project (read\_only=true by default).  
* After applying migrations locally or to dev:  
  * Inspect table schemas, foreign keys, and GIN/B-tree indexes via Supabase MCP.  
  * Run **Supabase Security Advisors** (Splinter) via MCP to confirm zero exposed tables without RLS and zero leaking views.  
  * Verify x\_connection\_secrets cannot be queried using a normal authenticated user JWT (must return 0 rows / permission denied).

### **Phase 2: Backend & Runtime Verification (next-devtools-mcp \+ Vitest)**

* Start the dev server (npm run dev), exposing /\_next/mcp on Next.js 16\.  
* Run npm test (Vitest) covering:  
  * AES-256-GCM encrypt/decrypt round-trips and tamper detection.  
  * X OAuth PKCE code\_verifier / code\_challenge generation and dual-mode (platform vs byo) routing.  
  * AI categorization Zod schema parsing and AI\_NoOutputGeneratedError fallback behavior.  
  * Stripe webhook signature verification, duplicate event.id idempotency, and status transitions.  
* Use **Next.js DevTools MCP** (nextjs\_index, nextjs\_call \-\> get\_errors, get\_routes, get\_logs) to verify zero build errors, zero hydration mismatches, and clean server logs across every route.

### **Phase 3: Billing & Webhook Verification (Stripe MCP \+ Stripe CLI)**

* Use **Stripe MCP** (authenticated via OAuth or an Agent-tagged restricted key, in **Test Mode** only) to inspect test products, \$5/month Price IDs, Customer Portal configuration, and test customer subscription states.  
* Run local webhook forwarding in a separate terminal:  
  stripe listen \--forward-to localhost:3000/api/stripe/webhook  
* Trigger and assert end-to-end state updates in Supabase profiles:  
  * stripe trigger checkout.session.completed \-\> subscription\_status \= 'active', subscription\_tier \= 'pro'  
  * stripe trigger customer.subscription.deleted \-\> subscription\_status \= 'canceled', subscription\_tier \= 'free'  
  * Replay the exact same event ID \-\> verify HTTP 200 and zero duplicate writes.

### **Phase 4: Frontend Quality, Accessibility & E2E (Playwright MCP \+ Chrome DevTools MCP \+ Web Skills)**

* Audit UI code against **vercel-react-best-practices** (eliminate async request waterfalls, minimize client bundle sizes) and **web-design-guidelines** (accessibility, keyboard navigation, responsive layout).  
* Run npx modern-web-guidance@latest legacy-scan to ensure native browser primitives (\<dialog\>, Popover API) are favored over unnecessary libraries.  
* Use **Playwright MCP** (@playwright/mcp) against http\://localhost:3000 to verify core user flows:  
  1. Unauthenticated redirect to login; authenticated dashboard load.  
  2. Opening the "Connect X Account" modal and verifying both 1-click OAuth and BYO Client ID/Secret tabs render and validate inputs.  
  3. Folder CRUD (create, rename, color change, delete) and Tag CRUD (create, assign to bookmark, filter, delete) with persistence across page reload.  
  4. Account-scoped filtering (@handle\_a vs @handle\_b vs All Accounts) and Cmd+K search.  
  5. Clicking "AI Auto-Organize" (with mocked AI Gateway fixture in E2E) and verifying folder/tag pills update immediately.  
  6. Billing page Upgrade & Manage Billing actions.  
* Use **Chrome DevTools MCP** (chrome-devtools-mcp) on key pages to verify:  
  * Zero uncaught console.error messages and zero unexpected 4xx/5xx network responses.  
  * Layout stability (CLS) and acceptable LCP/rendering performance on a 500-bookmark virtualized/paginated grid.

### **Phase 5: Final Pre-Completion Gate**

Before reporting any task complete, execute and report results for:

> 1. npm run typecheck && npm run lint (0 errors)  
> 2. npm test (all unit/integration tests pass)  
> 3. next-devtools-mcp get\_errors (0 runtime/build errors)  
> 4. Playwright E2E \+ Chrome DevTools console/network sweep (0 errors)  
> 5. Supabase Security Advisors check (0 missing-RLS alerts)  
> 1. [https\://github.com/xquik-dev/x-twitter-scraper/blob/master/skills/x-twitter-scraper/SKILL.md](https://github.com/xquik-dev/x-twitter-scraper/blob/master/skills/x-twitter-scraper/SKILL.md)  
> 2. How to add Stripe payments to a Next.js app with checkout, [https\://dev.to/greedy\_reader/how-to-add-stripe-payments-to-a-nextjs-app-with-checkout-webhooks-and-portal-2g6l](https://dev.to/greedy_reader/how-to-add-stripe-payments-to-a-nextjs-app-with-checkout-webhooks-and-portal-2g6l)  
> 3. How to Set Up Stripe Payments in Next.js 2026, [https\://shahmeerrizwan.com/blog/stripe-nextjs-setup-guide-2026](https://shahmeerrizwan.com/blog/stripe-nextjs-setup-guide-2026)  
> 4. Stripe Integration Guide for Next.js/Supabase Applications, [https\://www\.vibereference.com/auth-and-payments/stripe](https://www.vibereference.com/auth-and-payments/stripe)  
> 5. Is Your X History Private? Who Can See Each Tab \- ContextBolt, [https\://contextbolt.com/blog/is-x-history-private/](https://contextbolt.com/blog/is-x-history-private/)  
> 6. GitHub \- obra/superpowers: An agentic skills framework & software, [https\://github.com/obra/superpowers](https://github.com/obra/superpowers)  
> 7. A fan's comprehensive field guide to obra/superpowers — install, [https\://github.com/seyhunak/awesome\_superpowers](https://github.com/seyhunak/awesome_superpowers)  
> 8. Superpowers GitHub (2026): Install Obra's Skills Pack, [https\://antigravityskills.com/docs/superpowers](https://antigravityskills.com/docs/superpowers)  
> 9. Vercel React Best Practices \+ 2 speed skills \- seif.dev, [https\://seif.dev/blog/vercel-react-best-practices](https://seif.dev/blog/vercel-react-best-practices)