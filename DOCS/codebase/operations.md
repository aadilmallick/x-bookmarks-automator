# Operations

Everything an operator needs: environment variables, bringing a machine up from
zero, deploying, rotating secrets, and diagnosing the failures that actually
happen.

---

## 1. Environment variables

`.env.example` is the canonical list. `.env` is gitignored.

| Variable | Required | Server/browser | Purpose | Failure if missing |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | yes (defaults to `http://localhost:3000`) | both | OAuth redirect base, Stripe return URLs, same-origin allow-list | OAuth redirect mismatch; cross-origin check falls back to `Host` |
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

1. `vercel link` (or import the repo in the dashboard).
2. Add every variable from §1 to **Production** and **Preview**. Preview should
   point at a separate Supabase project or at least a separate Stripe test key.
3. Deploy.
4. Update `NEXT_PUBLIC_APP_URL` to the production origin and **redeploy** — it is
   baked into the bundle.
5. Add the production callback URI to the X app.
6. Create the Stripe webhook endpoint:
   - URL: `https://<domain>/api/stripe/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted`,
     `invoice.paid`, `invoice.payment_failed`
   - Copy the signing secret into `STRIPE_WEBHOOK_SECRET` and redeploy.
7. Run the migration against the production database.
8. Smoke test: sign in → connect X → sync → triage → checkout (test card
   `4242 4242 4242 4242`) → confirm `subscription_status = 'active'`.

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
