import type Stripe from "stripe";
import { jsonError, jsonOk } from "@/lib/api";
import { stripeWebhookSecret } from "@/lib/env";
import { tierForStatus } from "@/lib/plan";
import { getStripe } from "@/lib/stripe";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { SubscriptionStatus } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Stripe webhook — the ONLY place that grants or removes Pro access.
 *
 * Contract:
 *  - `runtime = "nodejs"` and the raw body via `req.text()`: signature
 *    verification is over exact bytes, so `req.json()` would break it.
 *  - Insert `event.id` into `stripe_events` before doing work. A duplicate key
 *    (23505) means Stripe is retrying an event we already handled → HTTP 200.
 *  - If persistence fails, the dedupe row is deleted and we return 500 so
 *    Stripe retries with the same event id.
 *
 * The redirect URL `/billing?success=1` never grants anything.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return jsonError("Missing Stripe signature.", 400);

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, stripeWebhookSecret());
  } catch (error) {
    // Bad signature is a client error; Stripe will not retry a 400.
    console.error("[stripe/webhook] signature verification failed", error instanceof Error ? error.message : error);
    return jsonError("Invalid Stripe signature.", 400);
  }

  const admin = getAdminSupabase();

  const { error: dedupeError } = await admin
    .from("stripe_events")
    .insert({ event_id: event.id, event_type: event.type });

  if (dedupeError) {
    if (dedupeError.code === "23505") {
      return jsonOk({ received: true, duplicate: true });
    }
    console.error("[stripe/webhook] could not record event", dedupeError.message);
    return jsonError("Could not record the event.", 500);
  }

  try {
    await handleEvent(event, admin);
    return jsonOk({ received: true });
  } catch (error) {
    await admin.from("stripe_events").delete().eq("event_id", event.id);
    console.error("[stripe/webhook] handler failed", event.type, error instanceof Error ? error.message : error);
    return jsonError("Webhook handler failed.", 500);
  }
}

interface BillingTarget {
  userId: string | null;
  customerId: string | null;
  email: string | null;
}

async function handleEvent(event: Stripe.Event, admin: SupabaseClient): Promise<void> {
  const stripe = getStripe();

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription") return;

      const subscriptionId =
        typeof session.subscription === "string" ? session.subscription : session.subscription?.id;

      let status: SubscriptionStatus = "active";
      let periodEnd: string | null = null;

      if (subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        status = mapStripeStatus(subscription.status);
        periodEnd = periodEndOf(subscription);
      }

      await applyBilling(admin, {
        userId: session.client_reference_id ?? null,
        customerId: typeof session.customer === "string" ? session.customer : (session.customer?.id ?? null),
        email: session.customer_details?.email ?? null,
      }, { status, periodEnd });
      return;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const subscription = event.data.object as Stripe.Subscription;
      await applyBilling(admin, {
        userId: subscription.metadata?.userId ?? null,
        customerId: typeof subscription.customer === "string" ? subscription.customer : null,
        email: null,
      }, {
        status: mapStripeStatus(subscription.status),
        periodEnd: periodEndOf(subscription),
      });
      return;
    }

    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      await applyBilling(admin, {
        userId: subscription.metadata?.userId ?? null,
        customerId: typeof subscription.customer === "string" ? subscription.customer : null,
        email: null,
      }, { status: "canceled", periodEnd: null });
      return;
    }

    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      const raw = invoice as unknown as {
        period_end?: number;
        subscription_details?: { metadata?: Record<string, string> };
        lines?: { data?: Array<{ period?: { end?: number } }> };
      };

      const lineEnd = raw.lines?.data?.[0]?.period?.end;
      const periodEnd = lineEnd ?? raw.period_end;

      await applyBilling(admin, {
        userId: raw.subscription_details?.metadata?.userId ?? null,
        customerId: typeof invoice.customer === "string" ? invoice.customer : null,
        email: invoice.customer_email ?? null,
      }, {
        status: "active",
        periodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      });
      return;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const raw = invoice as unknown as { subscription_details?: { metadata?: Record<string, string> } };

      await applyBilling(admin, {
        userId: raw.subscription_details?.metadata?.userId ?? null,
        customerId: typeof invoice.customer === "string" ? invoice.customer : null,
        email: invoice.customer_email ?? null,
      }, { status: "past_due", periodEnd: null });
      return;
    }

    default:
      // Recorded for the idempotency ledger, intentionally unhandled.
      return;
  }
}

async function applyBilling(
  admin: SupabaseClient,
  target: BillingTarget,
  state: { status: SubscriptionStatus; periodEnd: string | null },
): Promise<void> {
  const userId = await resolveUserId(admin, target);
  if (!userId) {
    // Throwing makes Stripe retry; the profile may exist a moment later.
    throw new Error(
      `No profile matches this Stripe customer (customer=${target.customerId ?? "none"}, email=${target.email ?? "none"}).`,
    );
  }

  const patch: Record<string, unknown> = {
    subscription_status: state.status,
    subscription_tier: tierForStatus(state.status),
    current_period_end: state.periodEnd,
    updated_at: new Date().toISOString(),
  };
  if (target.customerId) patch.stripe_customer_id = target.customerId;

  const { error } = await admin.from("profiles").update(patch).eq("id", userId);
  if (error) throw new Error(`Failed to update profile ${userId}: ${error.message}`);
}

async function resolveUserId(admin: SupabaseClient, target: BillingTarget): Promise<string | null> {
  if (target.userId) return target.userId;

  if (target.customerId) {
    const { data } = await admin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", target.customerId)
      .maybeSingle<{ id: string }>();
    if (data) return data.id;
  }

  if (target.email) {
    const { data } = await admin
      .from("profiles")
      .select("id")
      .eq("email", target.email)
      .maybeSingle<{ id: string }>();
    if (data) return data.id;
  }

  return null;
}

function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
      return "past_due";
    case "canceled":
    case "unpaid":
    case "incomplete_expired":
      return "canceled";
    default:
      return "free";
  }
}

/**
 * `current_period_end` moved onto subscription items in newer Stripe API
 * versions; read both shapes so the code survives the migration.
 */
function periodEndOf(subscription: Stripe.Subscription): string | null {
  const item = subscription.items?.data?.[0] as unknown as { current_period_end?: number } | undefined;
  const legacy = subscription as unknown as { current_period_end?: number; cancel_at?: number };
  const seconds = item?.current_period_end ?? legacy.current_period_end ?? legacy.cancel_at ?? null;
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}
