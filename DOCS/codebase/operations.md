# Operations

Everything an operator needs: environment variables, bringing a machine up from
zero, deploying, rotating secrets, and diagnosing the failures that actually
happen.

---

## 1. Environment variables

`.env.example` is the canonical list. `.env` is gitignored. Production values
live in `.env.prod`, which is **registered with OpenEnv as a sensitive file**: it
is encrypted as `.env.prod.enc` with the plaintext removed, so read it only
through the CLI (`openenv exec .env.prod -- <cmd>`; `openenv keys .env.prod` lists
names). `openenv.json`, `.env.prod.enc` and `.openenv.key` are all gitignored.

| Variable | Required | Server/browser | Purpose | Failure if missing |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | yes in production (development falls back to `http://localhost:3000`) | both | OAuth redirect base, Stripe return URLs, same-origin allow-list | **Production throws** rather than falling back; a wrong value causes an OAuth redirect mismatch and sends Stripe users to localhost |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | both | Supabase project URL | `requireEnv` throws on first data access |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | both | `sb_publishable_…`, safe in the browser | — |
| `SUPABASE_SECRET_KEY` | yes | server | `sb_secret_…`; bypasses RLS for vault + webhooks | Vault reads fail; webhook cannot write |
| `TOKEN_ENCRYPTION_KEY` | yes | server | 64 hex chars (32 bytes) for AES-256-GCM | `EncryptionError` on connect and sync |
| `X_PLATFORM_CLIENT_ID` | for platform mode | server | X OAuth app id | 1-click connect unavailable; BYO still works |
| `X_PLATFORM_CLIENT_SECRET` | for platform mode | server | X OAuth app secret | Token exchange fails |
| `X_BEARER_TOKEN` | no | server | Reserved for app-only public reads; nothing in the current code path requires it | — |
| `AI_GATEWAY_API_KEY` | yes off-Vercel | server | AI Gateway key; on Vercel OIDC can replace it | Triage/briefs return `failedChunks` |
| `AI_GATEWAY_MODEL` | no (defaults) | server | `provider/model` id | Falls back to `stealth/tinsel-alpha` (supports structured output; `nvidia/nemotron-3.5-lightning-free` uses the JSON-text fallback) |
| `STRIPE_SECRET_KEY` | yes | server | `sk_test_…` / `sk_live_…` | Checkout and portal 500 |
| `STRIPE_WEBHOOK_SECRET` | yes | server | `whsec_…` | Every webhook returns 400 |
| `CONTACT_EMAIL` | no (defaults to `DEFAULT_CONTACT_EMAIL` in `src/lib/env.ts`) | server | The address published on `/terms` and `/privacy`, and the `mailto:` X or Stripe reviewers click | Both pages are static, so the value is baked in at build: changing it needs a redeploy, not just an env edit |
| `STRIPE_PRICE_ID` | yes | server | `price_…` for the $5/month recurring price | Checkout fails with an invalid price |

Stack-wide rules:

- `NEXT_PUBLIC_*` is inlined into the client bundle at build time. Changing one
  requires a **rebuild**, not just a restart.
- Empty string is treated as absent (`optionalEnv`/`requireEnv`), so
  `STRIPE_WEBHOOK_SECRET=` is the same as unset.
- Nothing server-only may be read outside `src/lib/env.ts`, so this table is
  exhaustive by construction.

### Generating `TOKEN_ENCRYPTION_KEY`

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- Must be exactly 64 hex characters; `parseEncryptionKey` rejects anything else
  with an actionable message.
- **Never reuse** the value between local, preview, and production. A shared key
  means a leaked `.env` compromises every environment.
- Changing it invalidates every stored connection (see §5).

---

## 2. Local setup from zero

```bash
# 1. Install (Bun or npm both work)
bun install

# 2. Configure
cp .env.example .env
# fill in the values from §1
source scripts/source-env.sh .env   # optional: exports them into your shell

# 3. Database
supabase link --project-ref <ref>
supabase db push --password "$SUPABASE_DATABASE_PASSWORD" --include-all

# 4. Run
bun run dev            # http://localhost:3000
```

The migration is idempotent, so re-running `db push` on an already-migrated
project is harmless.

### Registering the X redirect URI

On console.x.com, the app's callback must be exactly:

```
http://localhost:3000/api/x/oauth/callback      (development)
https://<your-domain>/api/x/oauth/callback      (production)
```

X compares the string exactly; `http` vs `https` and trailing slashes matter.

### Stripe locally

```bash
stripe login
stripe listen --forward-to localhost:3000/api/stripe/webhook
# copy the printed whsec_… into STRIPE_WEBHOOK_SECRET and restart the dev server
```

The CLI's webhook secret is stable for the CLI session; the Dashboard endpoint's
secret is different and belongs in production.

---

## 3. Deploying to Vercel

Project: `x-bookmarks-automator` (`prj_jo1JwzJvrUpl7weXglOwX7LNRVMG`,
`aadilmallicks-projects`). Production origin: **https://x-bookmarks-automator.vercel.app**.

### 3.1 Production checklist

Order matters: each console step exists to accept a URL that the deploy will
send. Do 1–3 before the first deploy, 4–6 after it.

**Already done for this project (verify, don't redo):**

- Vercel project linked locally (`.vercel/repo.json`), 13 variables pushed to
  **Production** — 10 as Secrets, `NEXT_PUBLIC_*` as Config (Vercel refuses
  `NEXT_PUBLIC_*` as a Secret, correctly: they are in the client bundle).
- `.env.prod` registered in `openenv.json` as **sensitive** (13 keys, encrypted
  at rest, plaintext removed). Read it only through
  `openenv exec .env.prod -- <cmd>`.
- Stripe endpoint `we_1UjpAm4c98D8l9HMvm1kVx66` → the production webhook URL,
  subscribed to the six events in §3.4, signing secret already in
  `STRIPE_WEBHOOK_SECRET` of `.env.prod` *and* in Vercel. It is **sandbox mode**
  (`livemode: false`) until step 6.

| # | Where | Action | Why it breaks otherwise |
| --- | --- | --- | --- |
| 1 | console.x.com → your app → User authentication | Add `https://x-bookmarks-automator.vercel.app/api/x/oauth/callback` to the callback URLs **without removing** `http://localhost:3000/api/x/oauth/callback` | X matches the string exactly; "connect X" fails at the authorize step with a redirect-URI error |
| 2 | Supabase → Authentication → URL Configuration | Site URL = the production origin; add `https://x-bookmarks-automator.vercel.app/**` (and keep `http://localhost:3000/**`) to Redirect URLs | Magic-link sign-in lands on localhost and the session cookie is never set |
| 3 | Vercel → Settings → Environment Variables | Confirm all 13 names from §1 exist in **Production** (`vercel env ls --environment production`) | A missing one throws `Missing required environment variable …` on first use |
| 4 | — | Deploy (`git push` to the connected repo, or `vercel --prod`) | Nothing is served |
| 5 | Stripe → Developers → Webhooks | Point the endpoint at `https://x-bookmarks-automator.vercel.app/api/stripe/webhook` (already created for you) and send a test event | Pro is granted by the webhook, not the checkout return |
| 6 | Stripe (live mode, see §3.2) | Create the live price + live endpoint, then replace `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` and redeploy | Prod currently takes **test cards only** and charges nothing |
| 7 | — | Smoke test, §3.5 | — |

**Preview variables are intentionally unset.** X and Stripe match callback URLs
as exact strings, so a per-deploy preview origin cannot complete OAuth or receive
webhooks; a preview deployment therefore shows the login page and nothing that
needs an integration. Add them only if a preview is pointed at its own X app and
Stripe test endpoint.

### 3.2 What is still a development key

Everything else in `.env.prod` is a real production value for a single-tenant
app; these three are sandbox values that *work in production but do not move
money*:

| Variable | Current | Must become |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | `sk_test_…` from sandbox `acct_1UjL3J4c98D8l9HM` | `sk_live_…` from the real Stripe account |
| `STRIPE_PRICE_ID` | `price_1UjN9x4c98D8l9HM2kWPCpok` ("Pro Monthly", $5/mo, sandbox) | a **live-mode** price; test-mode ids do not exist in live mode (`No such price`) |
| `STRIPE_WEBHOOK_SECRET` | the sandbox endpoint's `whsec_…` (created for this domain) | the live endpoint's `whsec_…`; secrets are per-endpoint and per-mode |

A live key **cannot be minted by tooling**: the Stripe CLI on this machine is
logged into a sandbox (`acct_1UjL3J4c98D8l9HM`), which only ever issues test
keys. Live keys must be copied from the real account's Dashboard → Developers →
API keys, then:

```bash
# value never enters argv or shell history
openenv exec .env.prod -- sh -c 'printf %s "$NEW_STRIPE_LIVE_KEY"' | openenv set .env.prod STRIPE_SECRET_KEY --stdin
openenv set .env.prod STRIPE_PRICE_ID price_…
openenv exec .env.prod -- node -e '
  const {execFileSync}=require("child_process");
  for (const k of ["STRIPE_SECRET_KEY","STRIPE_PRICE_ID","STRIPE_WEBHOOK_SECRET"])
    execFileSync("vercel",["env","add",k,"--environment","production","--force","--sensitive"],
      {input:process.env[k]+"\n",stdio:["pipe","ignore","pipe"]});'
```

**Shared database caveat.** Production points at the *same* Supabase project as
development (`yhecxtsaaaquglscmmeb`), so `TOKEN_ENCRYPTION_KEY` was intentionally
copied rather than regenerated — the §1 rule "never reuse the key" only holds
once production has its own database. Reusing it is what keeps the X connections
written by local runs decryptable. Splitting into a dedicated production project
is the clean fix: create it, push the migrations, generate a fresh
`TOKEN_ENCRYPTION_KEY`, and replace `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` together.

**Deliberately not pushed** (present in `.env`, read by nothing in `src/`):
`SUPABASE_DATABASE_PASSWORD` (CLI only), `X_BEARER_TOKEN`, `BEARER_TOKEN`,
`X_CLIENT_ID` / `X_CLIENT_SECRET` (legacy BYO pair; the app uses
`X_PLATFORM_*`), `STRIPE_SECRET_SANDBOX_KEY`, `STRIPE_SANDBOX_PUBLISHABLE_KEY`,
`STRIPE_AGENT_KEY`, `VERCEL_AI_GATEWAY_FREE`. Adding them to Vercel would imply
they are load-bearing.

### 3.3 How the production origin propagates

`NEXT_PUBLIC_APP_URL` is the only place the domain lives. It is inlined at build
time, so **changing it requires a redeploy, not a restart**.

| Consumer | Derived value | If wrong |
| --- | --- | --- |
| `xCallbackUrl()` → X authorize + token exchange | `<origin>/api/x/oauth/callback` | X rejects the redirect; connecting an account is impossible |
| Stripe checkout `success_url` / `cancel_url` | `<origin>/billing?success=1` | User pays, then lands on localhost — looks like a lost payment |
| Stripe billing portal `return_url` | `<origin>/billing` | Portal dead-ends after a plan change |
| `isSameOriginRequest()` (all cookie-authenticated mutations) | `<origin>` in the allow-list, plus the `Host` header | Cross-origin 403s on every POST |
| Cookie `secure` flag (OAuth state, BYO staging) | `https` ⇒ secure | Cookies silently dropped over HTTPS |
| Supabase magic links | *not* from this variable — the browser sends `window.location.origin` to `/auth/callback` | Supabase's own allow-list must contain the origin (step 2) |

To move to a custom domain later: change `NEXT_PUBLIC_APP_URL` in `.env.prod` and
Vercel, redeploy, then repeat checklist steps 1, 2, and 5 (X callback, Supabase
redirect, Stripe endpoint URL). Nothing else in the codebase names the host.

### 3.4 Stripe endpoint events

```
checkout.session.completed
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
invoice.paid
invoice.payment_failed
```

Exactly the `case` labels in `src/app/api/stripe/webhook/route.ts`; anything else
is acknowledged and ignored. `stripe listen` (local) and a Dashboard endpoint are
*different* secrets — the CLI's `whsec_…` never validates real webhooks, which is
why production has its own endpoint.

### 3.5 Smoke test after every deploy

Sign in with a magic link → connect X → sync → open the AI drawer → run one
preview with **Apply** → undo it. Then, in sandbox mode, checkout with
`4242 4242 4242 4242` and confirm `profiles.subscription_status = 'active'` and
a `stripe_events` row for `checkout.session.completed`.

### Runtime notes

- Route handlers use `node:crypto`, the Stripe SDK signature check, and Storage
  uploads. They need the **Node** runtime, not Edge.
- `proxy.ts` runs per request; it must stay cheap. It performs no database
  queries.

---

## 4. Observability

| What | Where |
| --- | --- |
| Function logs | Vercel → Project → Logs (filter by `/api/x/`, `/api/ai/`, `/api/stripe/`) |
| Sync errors, per user | `x_connections.last_error` (truncated to 500 chars) and `sync_status` |
| Webhook outcomes | `stripe_events` (what arrived) + Vercel logs (what happened) |
| Plan state | `profiles.subscription_status`, `subscription_tier`, `current_period_end` |
| Failed AI chunks | response field `failedChunks`; server log `[ai/categorize] generation failed` |
| RLS health | Supabase → Advisors (security) |

Useful queries:

```sql
-- connections stuck in error
select id, user_id, x_username, last_error, last_synced_at
from x_connections where sync_status = 'error' order by updated_at desc;

-- recent webhook ledger
select event_type, count(*) from stripe_events
group by 1 order by 2 desc;

-- who is on Pro
select subscription_status, subscription_tier, count(*)
from profiles group by 1, 2;

-- bookmarks per connection (quota visibility)
select connection_id, count(*) from bookmarks group by 1 order by 2 desc;
```

Logs never contain token values, client secrets, or full request bodies. If you
need to inspect a secret, use `scripts/mask-secret` rather than echoing it.

---

## 5. Secret rotation

| Secret | Procedure | Blast radius |
| --- | --- | --- |
| `TOKEN_ENCRYPTION_KEY` | Re-encrypt every vault row with the new key (see [security.md §2](./security.md#rotating-the-key)), then swap env and redeploy | Every X connection breaks until re-encrypted |
| `SUPABASE_SECRET_KEY` | Roll in Supabase, update env, redeploy | Vault + webhooks fail between rollout and deploy |
| X client secret | Roll in console.x.com, update env, redeploy | New authorizations and refreshes fail until deployed. Existing access tokens keep working until expiry; existing refresh tokens were minted under the old secret and **may stop refreshing** — reconnect |
| `STRIPE_SECRET_KEY` | Roll in Stripe, update env, redeploy | Checkout/portal fail during the window |
| `STRIPE_WEBHOOK_SECRET` | Only changes when the endpoint is recreated; update both together | Webhooks 400 during the window (Stripe retries for days) |
| `AI_GATEWAY_API_KEY` | Roll in the Gateway, update env, redeploy | AI returns `failedChunks` during the window |

Rule of thumb: rotate during low traffic, deploy immediately after rolling, and
verify with one real request per integration.

---

## 6. Common failures

### `Missing required environment variable …`

Thrown lazily by `requireEnv`. The message names the variable. Add it to `.env`
(local) or the Vercel project (deployed), then restart/redeploy. For
`NEXT_PUBLIC_*`, remember a redeploy is required.

### `EncryptionError: TOKEN_ENCRYPTION_KEY must be 64 hex characters`

The value is too short, contains non-hex characters, or has quotes from being
copied with `KEY="…"` into a system that does not strip them. Regenerate with the
one-liner in §1.

### `EncryptionError: Decryption failed: wrong key or tampered ciphertext`

Either the key changed, or a row was written under a different key. There is no
automatic recovery; the affected connections must be re-authorized. Confirm with:

```sql
select connection_id, updated_at from x_connection_secrets order by updated_at;
```

Rows written before a key change will cluster at the old timestamp.

### Production serves 500 on `/` while `/login` returns 200

The function log says `Missing required environment variable
NEXT_PUBLIC_SUPABASE_URL`: the landing page is a dynamic render that calls
`getAuthContext()`, so a build without variables fails there first. `NEXT_PUBLIC_*`
are **inlined at build time** — add them, then rebuild (`vercel redeploy`, or push
the repo). Adding a server-only secret and waiting changes nothing; the running
deployment keeps the values it was built with.

### X returns 401 on every sync

Check, in order:

1. Is `token_expires_at` in the past? Then the refresh failed — look for
   `XOAuthError` in logs.
2. `invalid_grant` on refresh means the refresh token was revoked or already
   consumed (rotation is single-use). The user must reconnect.
3. Is the app's callback URL still registered on console.x.com? Changing
   `NEXT_PUBLIC_APP_URL` without updating X breaks new connections.

### Webhook returns 400

`stripe.webhooks.constructEvent` failed. Causes: wrong `STRIPE_WEBHOOK_SECRET`,
body parsed before verification, or the secret belongs to a different endpoint
(the CLI secret is not the Dashboard secret). The route must read
`await req.text()` and verify exactly that string — parsing with `req.json()`
first makes the signature unmatchable.

### Webhook returns 500

Signature was fine but the database write failed. The handler deletes the
`stripe_events` row and returns 500 **on purpose**, so Stripe retries. Investigate
the logged Supabase error; do not "fix" it by returning 200.

### Checkout 500 with `No such price`

`STRIPE_PRICE_ID` belongs to a different Stripe mode (test vs live) or was
deleted. Prices are mode-specific: a test-mode `price_…` does not exist in live
mode.

### Pro not granted after paying

1. `select * from profiles where email = '…'` — is `stripe_customer_id` set?
2. If null, the customer was created but not persisted, or the webhook never
   matched the user. Check `stripe_events` for the event id.
3. Confirm the webhook endpoint is subscribed to `checkout.session.completed`.

### Sync works but media never archives

Expected on the free tier (`mediaArchive: false`). On Pro, check for a download
failure: `media_items[].storagePath` will be `null` while `url` is populated. The
bookmark is still correct; archival is best-effort by design.

### `getClaims()` returns null in production but login worked

Almost always a cookie-domain or `secure` mismatch: the app is served over HTTPS
but `NEXT_PUBLIC_APP_URL` (or the proxy's secure flag) disagrees. Ensure the
production origin is `https://…` everywhere.

---

## 7. Backup and retention

- Supabase takes automatic daily backups on paid plans; verify the PITR window
  before relying on it.
- `bookmark-media` is **not** backed up by Postgres. It is reproducible only by
  re-syncing (and only while the tweet still exists). Treat it as durable
  user data and include it in any storage backup plan.
- `stripe_events` grows monotonically. A nightly
  `delete from stripe_events where processed_at < now() - interval '90 days'`
  is safe once you no longer need replay forensics — Stripe retries for days, not
  months.

---

## Cross-references

- Variable list also appears in [architecture.md](./architecture.md)
- Key rotation detail → [security.md](./security.md)
- Webhook contract → [billing.md](./billing.md)
