# MarkVault — developer documentation

MarkVault is a private vault for X (Twitter) bookmarks. It connects one or more X
accounts, mirrors their bookmarks into Postgres, archives attached media before
the original post can be deleted, and layers organization on top: AI triage,
folders, tags, full-text search, reading briefs, and Markdown/JSON/CSV export.
Pro is a $5/month Stripe subscription.

This folder is the engineering documentation. It describes the code as shipped,
not the original plan; where the two differ, it says so.

---

## 10-minute tour

### 0. What runs where

| Piece | Technology |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind v4 |
| Auth, DB, files | Supabase (Auth, Postgres + RLS, two private Storage buckets) |
| AI | AI SDK 7 (`ai`) → Vercel AI Gateway |
| Billing | Stripe Checkout + Customer Portal + webhooks |

Read [architecture.md](./architecture.md) for the diagram and the trust
boundaries, then come back here for the flows.

### 1. The module map

```
proxy.ts                     session refresh + route guards (Next 16 proxy)
src/lib/env.ts               every env var, lazily validated
src/lib/auth.ts              getAuthContext() / getUser() — the only identity source
src/lib/api.ts               jsonOk/jsonError, parseBody, isSameOriginRequest
src/lib/validation.ts        every Zod request schema + query parsing
src/lib/types.ts             domain types mirroring the SQL
src/lib/bookmarks.ts         BOOKMARK_SELECT + nested-row → BookmarkWithRelations mapper
src/lib/briefs.ts            saveBrief()/deleteBrief() (row + doc-exports object)
src/lib/stripe.ts            lazy Stripe client (server-only)
src/lib/crypto.ts            AES-256-GCM vault primitives
src/lib/oauth-state.ts       encrypted OAuth handshake cookie
src/lib/x-oauth.ts           PKCE + X token endpoint (no DB, no Next imports)
src/lib/x-tokens.ts          vault read/write + proactive refresh
src/lib/x-api.ts             /users/me and /users/{id}/bookmarks, tweet → row mapping
src/lib/sync.ts              the sync engine (quotas, dedupe, retry, media)
src/lib/media.ts             media download + Storage upload + signed URLs
src/lib/ai/*                 schema, prompts, triage pipeline, briefs, exports
src/lib/plan.ts              plan limits, status→tier mapping, sync budget
src/lib/supabase/*           browser / request-scoped / proxy / service-role clients
src/app/api/**               route handlers (see api.md for the full contract)
src/app/auth/**              Supabase PKCE callback + sign-out
supabase/migrations/0001_init.sql         schema, triggers, RLS, buckets
supabase/migrations/0002_bookmark_flags.sql  has_links / has_media + partial indexes
src/components/**            the workspace UI
tests/unit/**                127 Vitest tests (10 files)
tests/helpers/fake-supabase.ts  chainable fake client
tests/e2e/smoke.spec.ts      Playwright, signed-out surface
```

### 2. Five request lifecycles

#### (a) Signing in

1. `/login` renders `LoginForm` (`src/components/login-form.tsx`), which uses the
   **browser** Supabase client (`getBrowserSupabase()`), so only the publishable
   key is involved.
2. The form calls `signInWithOtp` (magic link) or `signInWithOAuth`
   (Google/GitHub). Supabase handles the provider round trip and sets the session
   cookie.
3. On the next request, `proxy.ts` builds a Supabase client with
   `createProxySupabaseClient`, calls `auth.getClaims()`, and forwards any
   refreshed cookies on both `request.cookies` and `response.cookies`.
4. If the visitor hits `/dashboard`, `/billing`, or `/settings` without a valid
   claim, the proxy redirects to `/login?next=<path>`; an authenticated visitor
   hitting `/login` is bounced to `/dashboard`.
5. The page itself never trusts the redirect: `dashboard/page.tsx` calls
   `getAuthContext()` → `supabase.auth.getUser()` and redirects again if the user
   cannot be verified.

Why both: `getClaims()` is a cheap local JWT check suitable for redirects;
`getUser()` is the authoritative check suitable for reads and writes. Details in
[architecture.md §3](./architecture.md#3-why-proxyts--getclaims-and-getuser-everywhere-else).

#### (b) Connecting an X account

```
ConnectXDialog
 ├─ "1-click"  → window.location.assign("/api/x/oauth/start?mode=platform")
 └─ "Your own X app"
       → POST /api/x/connections/byo/init { clientId, clientSecret }
       → { redirectUrl } → /api/x/oauth/start?mode=byo
```

1. `GET /api/x/oauth/start` generates a PKCE pair (`generatePkcePair()`) and a
   CSRF `state`, packs `{ state, codeVerifier, mode, clientId,
   encryptedClientSecret? }` into an AES-GCM encrypted, HTTP-only cookie
   (`OAUTH_STATE_COOKIE`, 10 minutes), and redirects to
   `https://x.com/i/oauth2/authorize` with scopes
   `tweet.read users.read bookmark.read offline.access`.
2. The user approves on X; X redirects to
   `/api/x/oauth/callback?code=…&state=…`.
3. The callback decrypts the cookie, compares `state` with `safeEqual`, exchanges
   the code at `https://api.x.com/2/oauth2/token` using the right client
   authentication (Basic for confidential clients), and calls `/2/users/me` to
   resolve the numeric id.
4. Tokens are encrypted (`encryptForVault`) and written to
   `x_connection_secrets` through the **service-role** client; the connection row
   is upserted on `(user_id, x_user_id)`.
5. The user lands on `/dashboard?connected=@handle`, which the workspace renders
   as a banner suggesting a sync.

Full protocol detail: [x-integration.md](./x-integration.md).

#### (c) Syncing bookmarks

1. `Workspace.syncConnection()` calls `POST /api/x/connections/:id/sync`.
2. The handler authenticates, loads the connection through the user-scoped
   client, and calls `syncConnection()` (`src/lib/sync.ts`).
3. Budget: `syncBudget({ limits, storedCount, authMode })` from
   `src/lib/plan.ts` — free stops at 100 stored, Pro platform at 800 reads per
   run, BYO app unbounded.
4. Credentials come from the vault; `ensureFreshToken()` refreshes within 2
   minutes of expiry and **persists the rotated refresh token immediately**.
5. Pages of 100 are read from `/2/users/{id}/bookmarks`. A page whose tweets are
   all already stored stops the run (`incremental_stop`) because older pages
   cannot contain anything new.
6. For Pro, media is downloaded (8 MB cap, 10 s timeout) and uploaded to
   `bookmark-media/{userId}/{tweetId}/{mediaKey}.{ext}`; failures leave
   `storagePath: null` but never lose the bookmark.
7. Rows are upserted on `(connection_id, x_tweet_id)` with
   `ignoreDuplicates`, so re-runs are free of duplicates.
8. `sync_status`, `last_synced_at`, and `sync_cursor` are updated; errors are
   stored in `last_error` (500 chars) and the UI shows them.

#### (d) AI triage

1. The user selects cards and clicks "AI auto-organize", which posts
   `{ bookmarkIds }` to `/api/ai/categorize`.
2. The handler requires an active Pro subscription, then calls
   `categorizeBookmarks(ids, { supabase, userId })`.
3. Bookmarks are re-loaded with `.eq("user_id", userId)` — client-supplied ids
   are never trusted. Folders and tags are loaded to form the taxonomy.
4. In chunks of 12, `generateText` runs with
   `output: Output.object({ schema: categorizationSchema })`. Tweet text is
   wrapped in `<untrusted_tweet_content>` and truncated to 700 chars.
5. Each returned item is validated three ways: the bookmark must be in the chunk,
   the folder id must belong to the user, and tags are re-slugified and capped at
   four. Only then are `folders`, `tags`, `bookmark_tags`, and the bookmark's
   `folder_id` / `ai_summary` / `eisenhower_quadrant` written.
6. A failed chunk increments `failedChunks` and applies nothing; those bookmarks
   stay in the Inbox for a retry.

#### (e) A Stripe upgrade

```
BillingView "Subscribe for $5/month"
  → POST /api/stripe/checkout
  → { url } → window.location.assign(url)
  → Stripe Checkout (test card 4242 4242 4242 4242)
  → redirect to /billing?success=1
  → Stripe POSTs /api/stripe/webhook
  → verify signature, dedupe on stripe_events.event_id
  → update profiles.subscription_status / subscription_tier / current_period_end
```

The success redirect only renders a message — **Pro is granted by the webhook,
never by the URL**. The billing page re-reads `profiles` on every render, so the
plan flips as soon as the event lands. `tierForStatus()` in `src/lib/plan.ts`
decides which Stripe statuses grant Pro (`active` and, during the retry window,
`past_due`).

See [billing.md](./billing.md).

---

## Documentation index

| File | Read it when |
| --- | --- |
| [architecture.md](./architecture.md) | You need the topology, the client matrix, or the "why" behind a decision |
| [database.md](./database.md) | You are touching schema, indexes, triggers, or RLS |
| [security.md](./security.md) | You are adding an endpoint, or reviewing one |
| [api.md](./api.md) | You are calling or changing an API route |
| [x-integration.md](./x-integration.md) | OAuth, token refresh, sync, media, or X rate limits |
| [ai.md](./ai.md) | Prompts, schemas, chunking, model choice, AI cost, agent chat, durable auto-organize jobs |
| [billing.md](./billing.md) | Stripe objects, webhooks, plan state, go-live |
| [testing.md](./testing.md) | Running or writing tests, manual verification |
| [operations.md](./operations.md) | Env vars, setup, deploy, rotation, incident triage |
| [frontend.md](./frontend.md) | Components, state ownership, tokens, shortcuts, a11y |
| [seo.md](./seo.md) | Metadata, OG cards, structured data, robots/sitemap/llms.txt, pricing page, the OpenAEO skill |

Upstream context lives in `DOCS/Research Report.md` (platform research) and
`DOCS/one-shot-prompt.md` (the build spec). Where the implementation diverges,
the divergence is recorded in [architecture.md §7](./architecture.md#known-deviations-from-the-original-spec).

---

## Conventions worth knowing before you edit

| Convention | Rule |
| --- | --- |
| Identity | `getUser()` in every handler. `getClaims()` only in `proxy.ts`. Never `getSession()` server-side. |
| Data access | User-scoped Supabase client by default; service role only for the vault, the Stripe ledger, and Storage uploads. |
| Validation | Every request body goes through `parseBody(request, zodSchema)`; failures are `422` with `path`/`message` issues. |
| Errors | `{ error: string, details?: unknown }` with `Cache-Control: no-store`. |
| Secrets | Only `src/lib/env.ts` reads `process.env`; only `src/lib/crypto.ts` handles keys. |
| Encryption | `vault` format `v1.<iv>.<tag>.<ciphertext>`; never store plaintext tokens. |
| AI | `generateText`/`streamText` + `output: Output.object`, `instructions` (not `system`), Zod schema, injected generator for tests. |
| Styling | CSS tokens from `globals.css`, never raw hex in components. |
| Types | Domain types live in `src/lib/types.ts` and mirror the SQL. |

---

## Status snapshot

Implemented: schema + RLS (two migrations), token vault, dual-mode X OAuth with
PKCE and rotation, sync engine with quotas and media archival, AI triage and
briefs, imports/exports, the full route surface under `src/app/api/**`, the
Stripe billing flow, the three-pane workspace, and this documentation.

Verified on the current tree: `bunx tsc --noEmit` clean, `bun run lint` clean,
`bun run build` succeeding with every route dynamic, and anonymous REST reads
returning either `[]` (RLS) or `42501` (revoked tables). `bun run test` currently
fails to load `tests/setup.ts`; the 10 suites last ran 127/127 green before that
edit — see [testing.md](./testing.md#1-vitest-configuration) for the one-line fix.

Known gaps (tracked in [security.md §8](./security.md#8-known-gaps) and
[frontend.md §9](./frontend.md#9-known-ui-gaps)): no rate limiting, no CSP, no
audit log, no distributed sync lock, no `pgvector` semantic search, and a fixed
100-row page size in the UI.
