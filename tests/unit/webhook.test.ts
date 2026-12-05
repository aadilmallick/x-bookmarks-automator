import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CallContext, FakeResult, FakeSupabase } from "../helpers/fake-supabase";

const h = vi.hoisted(() => ({
  /** Per-test fake database behaviour. */
  handler: (_ctx: CallContext): FakeResult => ({ data: null, error: null }),
}));

vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const client = createFakeSupabase((ctx) => h.handler(ctx));
  return { getAdminSupabase: () => client };
});

import { getAdminSupabase } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";

const { POST } = await import("@/app/api/stripe/webhook/route");

const SECRET = "whsec_unit_tests";

function calls(): CallContext[] {
  return (getAdminSupabase() as unknown as FakeSupabase).calls;
}

async function deliver(event: unknown, options: { signature?: string; secret?: string } = {}) {
  const payload = JSON.stringify(event);
  const signature =
    options.signature ??
    getStripe().webhooks.generateTestHeaderString({ payload, secret: options.secret ?? SECRET });

  const request = new Request("http://localhost:3000/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": signature },
    body: payload,
  });

  const response = await POST(request);
  return { response, body: (await response.json()) as Record<string, unknown> };
}

function event(type: string, object: unknown, id = "evt_1") {
  return { id, object: "event", type, data: { object } };
}

const subscription = {
  id: "sub_1",
  object: "subscription",
  customer: "cus_1",
  status: "active",
  metadata: { userId: "11111111-1111-4111-8111-111111111111" },
  items: { data: [{ current_period_end: 1790000000 }] },
};

beforeEach(() => {
  h.handler = () => ({ data: null, error: null });
  // The mocked admin client is a module singleton: reset its call log so each
  // test asserts only on its own writes.
  (getAdminSupabase() as unknown as FakeSupabase).calls.length = 0;
});

describe("Stripe webhook", () => {
  it("accepts a signature-verified subscription update and persists the tier", async () => {
    const { response, body } = await deliver(event("customer.subscription.updated", subscription));

    expect(response.status).toBe(200);
    expect(body.received).toBe(true);

    const insert = calls().find((call) => call.table === "stripe_events" && call.op === "insert");
    expect(insert?.payload).toMatchObject({ event_id: "evt_1", event_type: "customer.subscription.updated" });

    const update = calls().find((call) => call.table === "profiles" && call.op === "update");
    expect(update?.payload).toMatchObject({
      subscription_status: "active",
      subscription_tier: "pro",
      current_period_end: new Date(1790000000 * 1000).toISOString(),
      stripe_customer_id: "cus_1",
    });
  });

  it("keeps Pro during past_due", async () => {
    await deliver(event("customer.subscription.updated", { ...subscription, status: "past_due" }));

    const update = calls().find((call) => call.table === "profiles" && call.op === "update");
    expect(update?.payload).toMatchObject({ subscription_status: "past_due", subscription_tier: "pro" });
  });

  it("downgrades on subscription deletion", async () => {
    await deliver(event("customer.subscription.deleted", { ...subscription, status: "canceled" }));

    const update = calls().find((call) => call.table === "profiles" && call.op === "update");
    expect(update?.payload).toMatchObject({
      subscription_status: "canceled",
      subscription_tier: "free",
      current_period_end: null,
    });
  });

  it("marks a failed invoice payment as past_due", async () => {
    await deliver(
      event("invoice.payment_failed", {
        object: "invoice",
        customer: "cus_1",
        customer_email: "ada@example.com",
        subscription_details: { metadata: { userId: "11111111-1111-4111-8111-111111111111" } },
      }),
    );

    const update = calls().find((call) => call.table === "profiles" && call.op === "update");
    expect(update?.payload).toMatchObject({ subscription_status: "past_due", subscription_tier: "pro" });
  });

  it("activates Pro from a completed checkout session", async () => {
    await deliver(
      event("checkout.session.completed", {
        object: "checkout.session",
        mode: "subscription",
        customer: "cus_1",
        client_reference_id: "11111111-1111-4111-8111-111111111111",
        customer_details: { email: "ada@example.com" },
      }),
    );

    const update = calls().find((call) => call.table === "profiles" && call.op === "update");
    expect(update?.payload).toMatchObject({ subscription_status: "active", subscription_tier: "pro" });
  });

  it("ignores one-time checkout sessions", async () => {
    const { response } = await deliver(
      event("checkout.session.completed", {
        object: "checkout.session",
        mode: "payment",
        customer: "cus_1",
        client_reference_id: "11111111-1111-4111-8111-111111111111",
      }),
    );

    expect(response.status).toBe(200);
    expect(calls().some((call) => call.table === "profiles" && call.op === "update")).toBe(false);
  });

  it("returns 200 without writes for a duplicate event id", async () => {
    h.handler = (ctx) => {
      if (ctx.table === "stripe_events" && ctx.op === "insert") {
        return { error: { message: "duplicate key", code: "23505" } };
      }
      return { data: null, error: null };
    };

    const { response, body } = await deliver(event("customer.subscription.updated", subscription));

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ received: true, duplicate: true });
    expect(calls().some((call) => call.table === "profiles" && call.op === "update")).toBe(false);
  });

  it("rejects a bad signature with 400 and writes nothing", async () => {
    const { response } = await deliver(event("customer.subscription.updated", subscription), {
      signature: "t=1,v1=deadbeef",
    });

    expect(response.status).toBe(400);
    expect(calls()).toHaveLength(0);
  });

  it("rejects a payload signed with the wrong secret", async () => {
    const { response } = await deliver(event("customer.subscription.updated", subscription), {
      secret: "whsec_wrong",
    });
    expect(response.status).toBe(400);
  });

  it("rejects a request with no signature header", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/stripe/webhook", {
        method: "POST",
        body: JSON.stringify(event("customer.subscription.updated", subscription)),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("returns 500 and rolls back the dedupe row when the profile cannot be found", async () => {
    h.handler = (ctx) => {
      if (ctx.table === "profiles" && ctx.op === "select") return { data: null, error: null };
      return { data: null, error: null };
    };

    const { response } = await deliver(
      event("customer.subscription.updated", { ...subscription, metadata: {} }),
    );

    expect(response.status).toBe(500);
    const deleted = calls().find((call) => call.table === "stripe_events" && call.op === "delete");
    expect(deleted).toBeDefined();
  });

  it("falls back to the Stripe customer id when metadata has no user id", async () => {
    h.handler = (ctx) => {
      if (ctx.table === "profiles" && ctx.op === "select") {
        return { data: { id: "resolved-user" }, error: null };
      }
      return { data: null, error: null };
    };

    await deliver(
      event("customer.subscription.updated", {
        ...subscription,
        metadata: {},
      }),
    );

    const update = calls().find((call) => call.table === "profiles" && call.op === "update");
    expect(update?.filters.some((filter) => filter.column === "id" && filter.value === "resolved-user")).toBe(true);
  });

  it("acknowledges unhandled event types without writing", async () => {
    const { response, body } = await deliver(event("customer.created", { object: "customer" }));
    expect(response.status).toBe(200);
    expect(body.received).toBe(true);
    expect(calls().some((call) => call.table === "profiles")).toBe(false);
  });
});
