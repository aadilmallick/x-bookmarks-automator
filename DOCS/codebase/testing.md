# Testing

Two runners, both configured in the repo:

| Runner | Config | Command | Scope |
| --- | --- | --- | --- |
| Vitest 5 | `vitest.config.ts` | `bun run test` | Unit + integration-style tests in a Node environment |
| Playwright | `playwright.config.ts` | `bun run test:e2e` | Signed-out browser smoke tests against a running app |

Plus the gates that must pass before any change is called done:

```bash
bunx tsc --noEmit     # or: bun run typecheck
bun run lint          # ESLint flat config
bun run test          # 127 tests, 10 files
bun run build         # next build (also type-checks)
bun run test:e2e      # Playwright (needs Chromium + a server)
```

Current state: **10 suites / 127 test cases**. `bun run build` succeeds and marks
every route dynamic (`ƒ`).

> **Resolved harness note.** An earlier revision of `tests/setup.ts` called
> `Object.defineProperty(process.env, "NODE_ENV", …)`, which throws
> `TypeError: 'process.env' only accepts a configurable, writable, and enumerable data descriptor`.
> The line was removed: Vitest already sets `NODE_ENV=test`. The suite is green
> (`10 files / 127 tests passed`) — do not re-add a `NODE_ENV` assignment here.

---

## 1. Vitest configuration

```ts
// vitest.config.ts
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      // `server-only` throws outside an RSC graph; tests run in plain Node.
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    globals: true,
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx", "tests/integration/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    setupFiles: ["tests/setup.ts"],
    restoreMocks: true,
    coverage: { provider: "v8", reporter: ["text", "html"], include: ["src/lib/**/*.ts"] },
  },
});
```

Points that affect how you write a test:

- **`server-only` alias.** `src/lib/supabase/admin.ts` and `src/lib/stripe.ts`
  import the `server-only` guard, which throws in plain Node. `tests/stubs/server-only.ts`
  is an empty module aliased in, so any server module can be imported by a test.
  The real guard still runs during `next build`.
- **`environment: "node"` by default.** A component test would need a per-file
  docblock (`// @vitest-environment jsdom`); no component tests exist yet.
- **`globals: true`** — `describe`/`it`/`expect` need no import.
- **`restoreMocks: true`** — `vi.fn`/`vi.spyOn` are restored between tests.
- **`@/*` alias** comes from `vite-tsconfig-paths`.
- **Coverage is scoped to `src/lib/**`** — the pure logic layer.

`tests/e2e` is excluded from Vitest and from `tsc --noEmit` (Playwright compiles
its own specs), so browser specs may use Playwright-only types freely.

---

## 2. Directory layout

```
tests/
├── setup.ts                 deterministic env vars for every test
├── stubs/server-only.ts     alias target for the server-only guard
├── helpers/fake-supabase.ts chainable, awaitable Supabase stand-in
├── unit/                    10 suites (pure logic + mocked-client integration)
└── e2e/smoke.spec.ts        Playwright, signed-out surface only
```

There is **no** `tests/integration/` directory. The glob is listed in
`vitest.config.ts` for future use, but integration-style tests (route/engine code
against a fake Supabase and a fake `fetch`) currently live in `tests/unit/` —
`sync.test.ts` and `webhook.test.ts` are the two examples. Put a new test there
unless it genuinely spans processes.

---

## 3. What each suite asserts

| File | Covers | Notable cases |
| --- | --- | --- |
| `unit/crypto.test.ts` | `src/lib/crypto.ts` | Key parsing (hex/length/missing); round-trip of ASCII, unicode and JSON; `v1.iv.tag.ct` shape and segment lengths; fresh IV per call; tampered ciphertext **and** tampered tag both throw; wrong key throws; malformed payload throws; empty plaintext refused; 16-byte key refused; `safeEqual` length mismatch |
| `unit/taxonomy.test.ts` | `slug.ts`, `plan.ts`, `utils.ts` | Accent stripping, apostrophe handling, separator collapsing, truncation; tag dedupe/cap at 4; `safeSlug` fallback; `tierForStatus` incl. `past_due`; `syncBudget` (100 free, 800 Pro platform, unbounded BYO); `hostnameOf`/`domainLabel`/`truncate`/UTC `formatDate` |
| `unit/x-oauth.test.ts` | `src/lib/x-oauth.ts` | Verifier is 43 chars and challenge equals base64url(sha256); authorize URL carries every param and the four scopes; public client sends `client_id` and no `Authorization`; confidential client sends Basic and no `client_id`; non-2xx → `XOAuthError`; missing `refresh_token` throws; refresh posts `grant_type=refresh_token`; revoke returns `false` instead of throwing; 2-minute expiry margin |
| `unit/oauth-state.test.ts` | `src/lib/oauth-state.ts` | Platform and BYO payload round-trip; missing/tampered/wrong-key cookie → `null`; wrong-shape JSON → `null`; cookie is `httpOnly`, `sameSite=lax`, `path=/api/x`, `maxAge ≤ 600` |
| `unit/x-api.test.ts` | `src/lib/x-api.ts` | `mapTweetToRow` author/media/link mapping; `_normal` avatar upgraded to `_400x400`; duplicate `entities.urls` collapsed; missing media key skipped; unexpanded author falls back to `unknown`; URL carries `max_results`/`expansions`/`pagination_token`; `maxResults` clamped to 100; 401→`unauthorized`, 429→`rate_limited` (with `retryAfterSeconds`), 403/500 classified; `fetchXMe` empty payload throws |
| `unit/ai.test.ts` | `ai/schema.ts`, `ai/prompt.ts`, `ai/categorize.ts` | Valid response parses; unknown quadrant, >4 tags, empty tags, non-hex colour all rejected; request needs uuid ids; untrusted delimiters wrap tweet text and the instructions forbid following it; triage applies an existing folder + normalises/dedupes tags; creates a folder once; **ignores a hallucinated folder id**; ignores out-of-chunk bookmark ids; `null` generation increments `failedChunks` and writes nothing; folder-insert failure still records the summary; unowned client ids counted as `skipped` |
| `unit/export.test.ts` | `ai/brief.ts` exporters | YAML frontmatter + folder grouping + `Unfiled`; AI summary as a quote; outbound link; `_(no text)_`; CSV quotes/doubles `"`; one row per bookmark; nulls rendered as `""`; JSON envelope `app/version/count/exported_at`; JSON omits `user_id`/`connection_id` |
| `unit/media.test.ts` | `src/lib/media.ts` | Upload path `{userId}/{tweetId}/{key}.{ext}`; extension from `Content-Type`; video uses `previewUrl`; 404 download keeps the bookmark with `storagePath:null`; >8 MB skipped; storage error → `null` path; missing URL; cap of 4 items; signed URL from `bookmark-media` |
| `unit/sync.test.ts` | `src/lib/sync.ts` | Single-page insert with `user_id` from the session; `incremental_stop` when the page is fully stored; pagination follows `next_token` and ends with a cursor; free-tier cap stops mid-page; exhausted quota throws `plan_limit` **before** any fetch; 401 retried exactly once with a forced refresh; media archival only for Pro; X failure writes `sync_status:"error"`; missing connection → `not_found` |
| `unit/webhook.test.ts` | `src/app/api/stripe/webhook` | Signature-verified update persists status/tier/period/customer; `past_due` keeps Pro; deletion downgrades and clears the period; `invoice.payment_failed` → `past_due`; `checkout.session.completed` activates Pro; one-time (`mode:"payment"`) sessions ignored; duplicate `event_id` → 200 with no writes; bad signature → 400 and zero DB calls; wrong secret → 400; missing header → 400; unresolvable profile → 500 **and** ledger-row delete; customer-id fallback resolves the profile; unknown event type → 200 with no writes |

### Deliberately mocked

| Area | Why | How |
| --- | --- | --- |
| X API | No sandbox; every read is billable | `fetchImpl` injection returning real `Response` objects |
| AI Gateway | Cost and non-determinism | `categorizeBookmarks` accepts a `generate` function |
| Supabase | No local stack in unit runs | `createFakeSupabase()` chainable stand-in |
| Stripe signature | Real HMAC over the raw body is cheap and offline | `stripe.webhooks.generateTestHeaderString()` with the test secret |
| Storage | No bucket round-trips | Fake `storage.from().upload/createSignedUrl` |

---

## 4. The fake Supabase client

`tests/helpers/fake-supabase.ts` implements the subset of the PostgREST builder
the app uses, and it is **thenable**, so `await` works exactly as in production:

```ts
const supabase = createFakeSupabase((ctx) => {
  if (ctx.table === "x_connections" && ctx.op === "select") {
    return { data: connection, error: null };
  }
  if (ctx.table === "bookmarks" && ctx.op === "upsert") {
    return { data: (ctx.payload as unknown[]).map((_, i) => ({ id: `row-${i}` })), error: null };
  }
  return { data: null, error: null };
});
```

Every call is recorded in `supabase.calls` (`table`, `op`, `payload`, `filters`,
`terminal`), so assertions target **observable effects** rather than internal
ordering:

```ts
const update = findCall(supabase.calls, "bookmarks", "update");
expect(update?.payload).toMatchObject({ folder_id: "f1" });
```

Two pitfalls the suites already hit:

- **The module-level client is a singleton.** `webhook.test.ts` mocks
  `getAdminSupabase()` once; each test clears
  `(getAdminSupabase() as unknown as FakeSupabase).calls.length = 0` in
  `beforeEach`, otherwise a previous test's writes leak into the assertions.
- **A mocked `vi.fn()` with no declared arguments types `mock.calls` as `[]`.**
  Cast through `unknown` when destructuring:
  `fetchImpl.mock.calls[0] as unknown as [string, RequestInit]`.

`tests/setup.ts` only sets deterministic env vars (token key, Stripe test keys,
Supabase URLs, platform client credentials, model id). It does not install
`jest-dom` matchers; there are no DOM tests yet.

One constraint worth knowing: `process.env` in Node exposes `NODE_ENV` through a
restricted descriptor, so `Object.defineProperty(process.env, "NODE_ENV", …)`
throws, and `process.env.NODE_ENV = …` is rejected by `@types/node` as readonly.
Do not set it at all — Vitest already runs with `NODE_ENV=test`.

---

## 5. Playwright

`playwright.config.ts` starts `bun run dev` (or reuses a running server), waits
for `http://127.0.0.1:3000`, and runs `tests/e2e/*.spec.ts` on Chromium.

Prerequisite — install the browser once:

```bash
bunx playwright install chromium
```

`tests/e2e/smoke.spec.ts` currently covers the **signed-out** surface only:

1. `/` renders "MarkVault" and a sign-in link.
2. `/dashboard` redirects to `/login`.
3. `/billing` redirects to `/login`.
4. `/login` exposes the email field and the Google button.
5. an unknown route returns `404`.

Authenticated flows (connect dialog, folder/tag CRUD, AI triage, billing) are not
automated: they need a seeded Supabase user and a `storageState`, which does not
exist yet. That is the manual checklist in §6, not a passing test.

Playwright is **not** part of CI by default. Run it locally when you touch
routing, the auth gate, or the login form; `bun run build` and the Vitest suites
are the always-on gates.

---

## 6. Manual verification checklist

Run this before shipping a change, because it covers what the automated suites
deliberately mock out.

**Static**

- [ ] `bunx tsc --noEmit` — 0 errors
- [ ] `bun run lint` — 0 errors/warnings
- [ ] `bun run test` — 127 passing
- [ ] `bun run build` — succeeds

**Auth**

- [ ] Anonymous `/dashboard` → `307 /login?next=/dashboard`
- [ ] Magic link or OAuth completes; `/dashboard` loads
- [ ] Sign out clears the session; `/dashboard` redirects again

**X connection**

- [ ] 1-click connect reaches x.com with `code_challenge_method=S256` and the four scopes
- [ ] After consent, the account appears with the right `@handle` and avatar
- [ ] BYO mode rejects empty/short credentials and succeeds with valid ones
- [ ] Disconnect removes the row and its bookmarks

**Sync**

- [ ] Free account stops at 100 stored bookmarks with a clear message
- [ ] A second sync inserts 0 (`incremental_stop`)
- [ ] Archived media renders through signed URLs
- [ ] Forcing `token_expires_at` into the past triggers a refresh; both ciphertext columns change

**AI**

- [ ] Triage files cards, adds 2–4 tags, writes a summary
- [ ] Re-running triage does not duplicate folders or tags
- [ ] With a bad `AI_GATEWAY_API_KEY`, the response reports `failedChunks` and nothing is half-written

**Billing**

- [ ] `stripe listen --forward-to localhost:3000/api/stripe/webhook` is running
- [ ] Checkout with `4242 4242 4242 4242` → `/billing?success=1` → Pro after the webhook
- [ ] Replaying the same event id returns 200 and changes nothing
- [ ] Portal opens; cancel-at-period-end is reflected after `customer.subscription.updated`

**Security**

- [ ] A second account cannot see the first account's folders, tags, or bookmarks
- [ ] `select * from x_connection_secrets` with a user JWT fails
- [ ] A `PATCH` to your own `profiles` with `subscription_tier:'pro'` does not change the tier

---

## 7. Adding tests for a new feature

1. Put pure logic in `src/lib/**` with injectable dependencies (`fetchImpl`,
   `generate`, a client object). If a function hard-codes `fetch` or imports the
   admin client directly, refactor before testing.
2. Add the happy path, the unauthenticated/unauthorised path, and the
   "foreign owner" path for anything id-based.
3. Assert on observable effects — arguments passed to a write, the returned
   summary, the thrown error type — not on internal call order beyond what
   correctness requires.
4. Keep fixtures small: a three-bookmark page proves pagination and dedupe as
   well as a hundred.
5. If you add a route, extend `api.md` in the same change; add a Playwright step
   only when the behaviour is user-visible and reachable without a seeded user.

---

## Cross-references

- Injection seams referenced above → [ai.md](./ai.md), [x-integration.md](./x-integration.md)
- Webhook behaviours to assert → [billing.md](./billing.md)
- Security cases worth proving → [security.md §9](./security.md#9-checklist-reviewing-a-new-api-route)
