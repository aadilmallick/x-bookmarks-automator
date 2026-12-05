# Architecture

MarkVault is a multi-tenant SaaS that mirrors a user's X (Twitter) bookmarks —
across several connected accounts — into Postgres, then adds organization on top:
AI triage, folders, tags, media archival, search, exports, and reading briefs.
Access to the paid tier is sold as a $5/month Stripe subscription.

This document describes how the pieces fit together. For the table-by-table
schema see [database.md](./database.md); for the reasoning behind the security
boundaries see [security.md](./security.md).

---

## 1. Topology

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Browser                                                                  │
│  • React 19 Client Components (dashboard, dialogs, command palette)      │
│  • @supabase/ssr browser client  — publishable key only                  │
│  • Supabase auth cookies (httpOnly, SameSite=Lax)                        │
└───────────────┬──────────────────────────────────────────────────────────┘
                │ HTTPS (same origin; no CORS surface)
┌───────────────▼──────────────────────────────────────────────────────────┐
│ Next.js 16 on Vercel (Node runtime)                                      │
│                                                                          │
│  proxy.ts ───────────► refresh session, getClaims(), route guards        │
│  Server Components ──► read data as the user (RLS applies)               │
│  Route Handlers ─────► authenticate with getUser(), then:                │
│      ├── user-scoped Supabase client   → bookmarks, folders, tags, …     │
│      ├── service-role client           → token vault, webhooks, storage  │
│      ├── X API v2 (Bearer)             → bookmarks, /users/me            │
│      ├── AI Gateway                    → categorization, briefs          │
│      └── Stripe SDK                    → checkout, portal, webhooks      │
└───────┬───────────────────┬────────────────────┬─────────────────────────┘
        │                   │                    │
┌───────▼────────┐ ┌────────▼─────────┐ ┌────────▼──────────┐
│ Supabase       │ │ X API v2         │ │ Vercel AI Gateway │
│ • Auth         │ │ • /users/me      │ │ • provider/model  │
│ • Postgres+RLS │ │ • /users/{id}/   │ │   routing         │
│ • Storage (2   │ │   bookmarks      │ └───────────────────┘
│   private      │ └──────────────────┘
│   buckets)     │
└────────────────┘        ┌────────────────────┐
                          │ Stripe (test/live) │
                          │ Checkout, Portal,  │
                          │ Webhooks           │
                          └────────────────────┘
```

There is no separate backend service, no queue, no cron. Every long-running unit
of work (a sync, an AI triage batch) is a route handler invoked by the user and
bounded by the plan quotas in `src/lib/plan.ts`.

---

## 2. The three tiers, and what each is allowed to do

| Tier | Code | Credentials it holds | Trust level |
| --- | --- | --- | --- |
| Browser | `src/app/**` client components, `src/lib/supabase/client.ts` | Supabase publishable (anon) key + the user's session cookie | Untrusted. Every request it makes is re-authenticated and constrained by RLS. |
| Next server | `proxy.ts`, Server Components, `src/app/api/**`, `src/lib/**` | `SUPABASE_SECRET_KEY`, `TOKEN_ENCRYPTION_KEY`, X client secret, AI Gateway key, Stripe secret | Trusted for orchestration, never for *deciding* who the user is — that comes from `getUser()`. |
| Data | Postgres + Storage | — | Enforces ownership through RLS policies even if the server code has a bug. |

The important consequence: **the server is not the only thing standing between
two tenants.** If a route handler forgets a `.eq("user_id", …)`, RLS still
returns zero rows. That is why the user-scoped client is the default everywhere
(`src/lib/supabase/server.ts`) and the service-role client is opt-in and rare
(`src/lib/supabase/admin.ts`).

### Which Supabase client to use

| Client | File | RLS | Use for |
| --- | --- | --- | --- |
| Browser | `src/lib/supabase/client.ts` | Applies as the signed-in user | Realtime-ish client reads, auth UI (`signInWithOAuth`, `signOut`) |
| Server (request-scoped) | `src/lib/supabase/server.ts` | Applies as the signed-in user | All route-handler data access, Server Components |
| Proxy | `src/lib/supabase/proxy-client.ts` | Applies as the signed-in user | Session refresh inside `proxy.ts` only |
| Service role | `src/lib/supabase/admin.ts` | **Bypassed** | `x_connection_secrets`, `stripe_events`, media uploads |

`src/lib/supabase/admin.ts` and `server.ts` import `server-only`, so an accidental
client import becomes a build error rather than a leaked key.

---

## 3. Why `proxy.ts` + `getClaims()`, and `getUser()` everywhere else

Next.js 16 renamed `middleware.ts` to `proxy.ts`; the file exports `proxy`. It
runs before rendering and before route handlers.

```
proxy(request)
  ├─ createProxySupabaseClient()   // writes refreshed cookies to request AND response
  ├─ supabase.auth.getClaims()     // local JWKS verification when asymmetric JWT
  ├─ /dashboard, /billing, /settings + anonymous  → 302 /login?next=…
  ├─ /login + authenticated                        → 302 /dashboard
  └─ NextResponse.next()
```

Why this split exists:

- **`getClaims()` is cheap.** It verifies the JWT against cached JWKS with
  WebCrypto, so the proxy can run on every navigation without an auth round trip.
  It answers "is this token valid?", which is exactly what a redirect decision
  needs.
- **`getClaims()` is not an authorization decision.** A valid token whose user
  was deleted, banned, or whose password changed should not be able to mutate
  data. Route handlers therefore call `supabase.auth.getUser()` — a real round
  trip to Supabase Auth — and gate every write on it (`src/lib/auth.ts`).
- **`getSession()` is never used server-side.** It reads the cookie and believes
  it. It is only safe for optimistic UI.

### The dual-cookie write

`createProxySupabaseClient` writes refreshed cookies to `request.cookies` **and**
`response.cookies`. Writing only the response produces the classic bug where the
new token is not visible until the next navigation; writing only the request
produces random logouts. See the comment block in
`src/lib/supabase/proxy-client.ts`.

### Matcher

```ts
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
```

API routes are intentionally *included* so that any `fetch()` from the client
also gets its cookie refreshed.

---

## 4. Request lifecycle: a mutation

Using `POST /api/folders` as the example:

1. `proxy.ts` refreshes the session and lets the request through (the folder API
   is not a redirect-guarded page, so the handler does the 401).
2. The handler calls `getAuthContext()` (`src/lib/auth.ts`) → `getUser()`.
   Anonymous → `401 {"error": …}`.
3. `isSameOriginRequest()` rejects a foreign `Origin` (`src/lib/api.ts`).
4. `parseBody(request, schema)` validates with Zod → `422` with `path`/`message`
   issues on failure (`src/lib/api.ts`).
5. The handler writes through the **user-scoped** client. RLS checks
   `(select auth.uid()) = user_id` on both `using` and `with check`.
6. The response is `Cache-Control: no-store`, because it contains tenant data.

Every mutating route follows this same shape; see [api.md](./api.md).

---

## 5. Long-running work: sync and AI

Both are synchronous route handlers with hard internal budgets, not jobs.

### Sync (`src/lib/sync.ts`)

```
POST /api/x/connections/:id/sync
  → load connection (user-scoped, RLS)
  → load profile → limitsFor(profile) → syncBudget({storedCount, authMode})
  → load credentials (admin) → ensureFreshToken (refresh + persist rotation)
  → loop pages of 100:
        fetchBookmarksPage()
        select existing x_tweet_ids for this page
        all known and !full ? stop "incremental_stop"
        archive media (Pro only) → upload to bookmark-media
        upsert (onConflict: connection_id,x_tweet_id, ignoreDuplicates)
        budget exhausted ? stop "cap_reached"
  → update sync_status / last_synced_at / sync_cursor
```

The budget (`src/lib/plan.ts`) is the cost control: free accounts stop at 100
stored bookmarks, Pro platform-app accounts read at most 800 per run, BYO-app
connections are unbounded because the user's own X developer account pays.

### AI triage (`src/lib/ai/categorize.ts`)

```
POST /api/ai/categorize
  → verify active Pro subscription
  → load owned bookmarks (ids are client-supplied; filter .eq("user_id"))
  → load folder taxonomy + existing tags
  → for each chunk of 12: generateText + Output.object(categorizationSchema)
  → validate ids against the chunk, folder ids against owned folders
  → upsert folders/tags by slug, update bookmarks, replace bookmark_tags
```

The model call is injected (`deps.generate`), so tests run the whole pipeline
with a fixture and no network. See [ai.md](./ai.md).

---

## 6. Units of cost and the quota map

| Cost centre | Who pays | Control |
| --- | --- | --- |
| X bookmark reads | Platform app owner (us) | `PLAN_LIMITS.*.maxBookmarksPerSync`, stored cap, incremental stop |
| X bookmark reads via BYO app | The user's own X account | No per-run cap |
| AI Gateway tokens | Platform app owner | Pro-only gate, 12-bookmark chunks, 700-char truncation, 120-bookmark brief cap |
| Supabase storage | Platform app owner | 8 MB per asset, 4 assets per tweet, Pro-only archival |
| Stripe fees | Platform app owner | Flat $5/month price |

`sync.ts` documents the reasoning: at a $5/month price, a naive "sync
everything, every time" design loses money on every heavy user. The three levers
— free stored cap, per-run read cap, early incremental stop — are what make the
subscription viable. Pricing assumptions behind those numbers live in
`DOCS/Research Report.md`; the enforcement lives in code.

---

## 7. Why these specific choices

| Decision | Rationale | Where |
| --- | --- | --- |
| `proxy.ts`, not `middleware.ts` | Next 16 renamed the convention. | `proxy.ts` |
| `getClaims()` in proxy, `getUser()` in handlers | Cheap redirect decisions vs. authoritative write gates. | `proxy.ts`, `src/lib/auth.ts` |
| AES-256-GCM in Node, not `pgsodium` | `pgsodium` is pending deprecation on Supabase; ciphertext never leaves the app boundary. | `src/lib/crypto.ts` |
| Token vault table with **zero** policies | RLS alone cannot express "nobody", but "RLS on + no policy + revoked grants" can. | `0001_init.sql` |
| `x_connection_secrets` separate from `x_connections` | Connection metadata is user-readable; key material must never be. | schema |
| Generated `tsvector` column | Full-text search without a trigger-maintained column or an extension beyond `pgcrypto`. | `0001_init.sql` |
| User-scoped client for bookmark writes | A missing `.eq(user_id)` still cannot cross tenants. | `src/lib/sync.ts` |
| Media downloaded server-side | Browser CORS and signed-URL lifetime make client archival fragile. | `src/lib/media.ts` |
| Model output re-validated against DB | The model is untrusted input, same as a tweet. | `src/lib/ai/categorize.ts` |
| `instructions` (not `system`) | AI SDK 7 renamed the option. | `src/lib/ai/*` |

### Known deviations from the original spec

`DOCS/one-shot-prompt.md` proposed a `pgvector` embedding column and hybrid
semantic search. The shipped schema implements full-text search only
(`bookmarks.fts` + GIN). There is no `embedding` column and no vector index. If
semantic search is added later it needs a new migration and an embedding job;
nothing in the current code depends on it.

---

## 8. Deployment topology

- **Vercel**: one Next.js project. `proxy.ts` runs per request; route handlers
  need the Node runtime (X token calls, `node:crypto`, Stripe signature
  verification, Supabase storage uploads).
- **Supabase**: hosted Postgres, Auth, and two private Storage buckets. The
  service-role key is a Vercel production env var, never exposed to the client.
- **Stripe**: test mode during development, live mode after go-live. Webhooks
  point at `https://<app>/api/stripe/webhook`.
- **AI Gateway**: one `AI_GATEWAY_API_KEY` (optional on Vercel, where OIDC can
  authenticate) and one `AI_GATEWAY_MODEL` string.

Scaling notes: everything is stateless per request except the Supabase clients
(memoised per process, which is safe because they hold no user state). Adding
instances needs no coordination.

---

## Cross-references

- Entity model, indexes, triggers, RLS matrix → [database.md](./database.md)
- Threat model, crypto format, review checklist → [security.md](./security.md)
- Route-by-route contract → [api.md](./api.md)
- OAuth and sync internals → [x-integration.md](./x-integration.md)
- Model usage and cost → [ai.md](./ai.md)
- Billing lifecycle → [billing.md](./billing.md)
