# Billing

One product, one price, one webhook. Pro is **$5/month**, sold through Stripe
Checkout and managed through the Stripe Customer Portal.

> **Status.** All three handlers are implemented in `src/app/api/stripe/` and
> covered by tests: `tests/unit/webhook.test.ts` (13 cases: signatures,
> idempotency, every handled event, the rollback path) and
> `tests/unit/taxonomy.test.ts` (`tierForStatus`). The product and the $5/month
> recurring price exist in Stripe **test** mode; `STRIPE_PRICE_ID` points at the
> test price.

---

## 1. Stripe objects

| Object | Value | Notes |
| --- | --- | --- |
| Product | `MarkVault Pro` | Description: "Unlimited X accounts, AI triage, media archive" |
| Price | `$5.00 USD`, `recurring.interval = month`, `per_unit` | Referenced by `STRIPE_PRICE_ID` |
| Customer | One per user | `profiles.stripe_customer_id`, `unique` |
| Subscription | Per customer | `metadata.userId = <auth user id>` |
| Checkout Session | `mode: "subscription"` | `client_reference_id = <auth user id>` |
| Billing Portal Session | Per customer | `return_url = ${APP_URL}/billing` |

Prices are **mode-specific**: a test-mode `price_…` does not exist in live mode.
The same applies to `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and every
`cus_…`/`sub_…` id. Never mix a test key with a live price.

Creating the objects (test mode):

```bash
stripe products create --name "MarkVault Pro" \
  --description "Unlimited X accounts, AI triage, media archive"

stripe prices create --product <prod_…> \
  -d "unit_amount=500" -d "currency=usd" -d "recurring[interval]=month" \
  --nickname "Pro Monthly"
```

Put the resulting `price_…` in `STRIPE_PRICE_ID`.

---

## 2. The upgrade flow

```
/billing  (BillingView)
   │  click "Subscribe for $5/month"
   ▼
POST /api/stripe/checkout           { }                       (authenticated)
   │  1. getUser()
   │  2. profiles.stripe_customer_id ?
   │        reuse
   │     else create customer { email, metadata.userId } and persist it NOW
   │  3. checkout.sessions.create({
   │        mode: "subscription",
   │        customer,
   │        line_items: [{ price: STRIPE_PRICE_ID, quantity: 1 }],
   │        client_reference_id: user.id,
   │        subscription_data: { metadata: { userId: user.id } },
   │        allow_promotion_codes: true,
   │        success_url: `${APP_URL}/billing?success=1`,
   │        cancel_url:  `${APP_URL}/billing?canceled=1`,
   │     })
   │  errors: 422 (account has no email)
   │          500 (customer id could not be persisted)
   │          502 (Stripe rejected the session)
   ▼
{ url } → window.location.assign(url)
   ▼
Stripe Checkout (hosted)  →  success_url
   ▼
POST /api/stripe/webhook            (Stripe → us, signed)
   │  verify → dedupe → update profiles
   ▼
/billing re-renders from profiles   →  "Pro plan", portal button appears
```

### Why the customer is persisted before the session

If `stripe_customer_id` were written after the session was created, a user who
abandoned checkout and tried again would get a second Stripe customer, and the
webhook would have to guess which one is real. Persisting first makes
`stripe_customer_id` the single identity anchor for every later event.

### Why the success redirect grants nothing

`/billing?success=1` only renders a confirmation banner (`billing/page.tsx`).
Anyone can visit that URL. Pro is granted exclusively by a signature-verified
webhook event writing `profiles`. This is the difference between a demo and a
product.

---

## 3. State machine

`profiles.subscription_status` and `subscription_tier` are written by the
webhook only. The mapping is centralised in `src/lib/plan.ts`:

```ts
export function tierForStatus(status: SubscriptionStatus): "free" | "pro" {
  return status === "active" || status === "past_due" ? "pro" : "free";
}
```

| Stripe state | `subscription_status` | `subscription_tier` | Access |
| --- | --- | --- | --- |
| `active`, `trialing` | `active` | `pro` | Full Pro |
| `past_due` | `past_due` | `pro` | **Grace**: still Pro |
| `canceled` (at period end, still paid) | `active` until period end | `pro` | Full Pro until `current_period_end` |
| `canceled` (immediate / period ended) | `canceled` | `free` | Free limits |
| `unpaid`, `incomplete_expired` | `canceled` | `free` | Free limits |
| no subscription | `free` | `free` | Free limits |

### The `past_due` decision

`past_due` keeps Pro. Stripe retries a failed payment for days; locking someone
out of an archive they have been building for months because a card expired
overnight is a worse outcome than a few days of unpaid access. The billing page
surfaces the state honestly — the badge shows `payment past due`.

When the retries are exhausted Stripe sends `customer.subscription.deleted`, which
drops the account to `free`.

### What "Pro" unlocks

| Capability | Free | Pro |
| --- | --- | --- |
| Connected X accounts | 1 | Unlimited |
| Stored bookmarks | 100 | Unlimited |
| Reads per platform-app sync | 100 | 800 |
| AI triage and briefs | — | Yes |
| Media archival | — | Yes |

Enforcement lives in `PLAN_LIMITS` / `limitsFor()` / `syncBudget()`
(`src/lib/plan.ts`); see [architecture.md §6](./architecture.md#6-units-of-cost-and-the-quota-map).

---

## 4. Webhook handling

### Contract (all enforced in `webhook/route.ts`)

| # | Rule | Why |
| --- | --- | --- |
| 1 | `export const runtime = "nodejs"` | Signature verification uses Node crypto inside the SDK |
| 2 | Read the raw body with `await req.text()` | Any parse/re-serialise changes the bytes and breaks the HMAC |
| 3 | `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)` | Rejects forged POSTs |
| 4 | Insert `event.id` into `stripe_events` **first** | `PRIMARY KEY` conflict (`23505`) means "already processed" → return `200` |
| 5 | On DB failure, delete the `stripe_events` row and return `500` | Stripe retries; returning `200` would silently drop the event forever |
| 6 | Resolve identity in a fixed order | `metadata.userId` / `client_reference_id` first (it is ours and exact), then `profiles.stripe_customer_id`, then `customer_email`. Never trust a single field |

### Event → action

| Event | Action |
| --- | --- |
| `checkout.session.completed` | Ignored unless `mode === "subscription"`. Resolve the user from `client_reference_id` → `customer_details.email`; **retrieve the subscription** to read its real status and period end (one extra Stripe call), falling back to `active`; record `stripe_customer_id` |
| `customer.subscription.created` | Same as `updated` |
| `customer.subscription.updated` | Map the Stripe status through `mapStripeStatus()` then `tierForStatus()`; set `current_period_end` |
| `customer.subscription.deleted` | `status = canceled`, `tier = free`, clear `current_period_end` |
| `invoice.paid` | `status = active`, `tier = pro`; refresh `current_period_end` |
| `invoice.payment_failed` | `status = past_due`, `tier = pro` (grace) |

The profile update must use the **service-role** client: `protect_profile_billing()`
reverts billing-column writes for any non-`service_role` request, so a webhook
using the user-scoped client would appear to succeed and change nothing. The same
applies to the `stripe_customer_id` write in `/api/stripe/checkout`, which is why
that route calls `getAdminSupabase()`.

### Two shape migrations the code anticipates

```ts
// Stripe statuses collapse onto four internal states.
function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":        return "active";
    case "past_due":        return "past_due";
    case "canceled":
    case "unpaid":
    case "incomplete_expired": return "canceled";
    default:                return "free";
  }
}

// current_period_end moved onto subscription items in newer API versions;
// read the item first, then the legacy top-level field, then cancel_at.
const seconds =
  subscription.items?.data?.[0]?.current_period_end ??
  subscription.current_period_end ??
  subscription.cancel_at ?? null;
```

`invoice.paid` reads the period from `lines.data[0].period.end` before
`invoice.period_end`, for the same reason.

### Idempotency

```sql
create table public.stripe_events (
  event_id     text primary key,
  event_type   text not null,
  processed_at timestamptz not null default now()
);
```

Stripe may deliver the same event more than once (and retries on `500`). The
primary key makes the second insert fail, and the handler answers `200` without
writing anything twice. This is why the ledger table has RLS enabled with **no
policies** — only the webhook may touch it.

---

## 5. Testing locally

```bash
# terminal 1
bun run dev

# terminal 2
stripe listen --forward-to localhost:3000/api/stripe/webhook
# → prints whsec_… ; put it in .env as STRIPE_WEBHOOK_SECRET, then restart the app
```

Then:

| Test | How | Expect |
| --- | --- | --- |
| Real checkout | Billing page → Subscribe → `4242 4242 4242 4242`, any future expiry, any CVC | Redirect to `/billing?success=1`; `profiles` flips to `active`/`pro` within seconds |
| Event without a browser | `stripe trigger checkout.session.completed` | `200` and a `stripe_events` row; may not match a real user, so check the log |
| Subscription update | `stripe trigger customer.subscription.updated` | Status/tier recomputed |
| Cancellation | `stripe trigger customer.subscription.deleted` | `status = canceled`, `tier = free` |
| Duplicate delivery | Re-send the same event id | `200`, no second write |
| Bad signature | `curl -X POST localhost:3000/api/stripe/webhook -d '{}'` | `400` |

Verifying state:

```sql
select email, subscription_status, subscription_tier, current_period_end, stripe_customer_id
from profiles order by updated_at desc limit 5;

select event_id, event_type, processed_at from stripe_events order by processed_at desc limit 10;
```

> The Stripe CLI's `whsec_…` is **not** the Dashboard endpoint's secret. Using one
> where the other is expected produces a `400` on every delivery.

---

## 6. Go-live checklist

1. Create the product and price in **live** mode; set `STRIPE_PRICE_ID` to the
   live `price_…`.
2. Set `STRIPE_SECRET_KEY` to the live `sk_live_…`.
3. Create the Dashboard webhook endpoint `https://<domain>/api/stripe/webhook`
   and subscribe it to: `checkout.session.completed`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`,
   `invoice.payment_failed`.
4. Copy the endpoint's signing secret into `STRIPE_WEBHOOK_SECRET`; redeploy.
5. Enable the Customer Portal in the Dashboard and confirm it allows
   cancellation and payment-method updates.
6. Run one real purchase with a live card (or a 100%-off coupon) and confirm the
   profile flips, then refund it.
7. Keep a `stripe listen` session available for incident triage: it replays real
   events and shows delivery failures.

---

## 7. Failure modes

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Checkout `500` "No such price" | Test price with a live key (or deleted price) | Recreate the price in the right mode |
| Checkout redirects but plan never changes | Webhook not subscribed to `checkout.session.completed`, or secret wrong (400s) | Check the endpoint's event list and the signing secret |
| Plan changes then reverts | Webhook wrote with a non-service-role client; the trigger reverted it | Use `getAdminSupabase()` |
| Duplicate customers for one email | `stripe_customer_id` was not persisted before creating the session | Backfill the correct `cus_…`, then clean up Stripe |
| Portal `409` | User has never checked out, so no `stripe_customer_id` | Create the customer first, or route them to checkout |
| Webhook `500` loops | DB error (constraint, missing column) | Fix the write; Stripe keeps retrying — do not return `200` to silence it |

---

## Cross-references

- Schema, triggers and RLS for `profiles` / `stripe_events` → [database.md](./database.md)
- Why billing columns are write-protected → [security.md §4](./security.md#4-privilege-escalation-the-profiles-trigger)
- Route contract → [api.md §11](./api.md#11-stripe)
- Plan enforcement → [architecture.md §6](./architecture.md#6-units-of-cost-and-the-quota-map)
