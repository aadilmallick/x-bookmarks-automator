import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { appUrl, stripePriceId } from "@/lib/env";
import { getStripe } from "@/lib/stripe";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Start a Pro subscription checkout.
 *
 * The Stripe customer id is written with the service-role client because the
 * `profiles` billing guard trigger blocks non-service-role writes to billing
 * columns — that same guard is what stops a user from self-upgrading.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to upgrade.", 401);

  const email = auth.user.email;
  if (!email) return jsonError("Your account has no email address.", 422);

  const stripe = getStripe();
  const profile = await getProfile(auth.supabase, auth.user.id);

  let customerId = profile?.stripe_customer_id ?? null;

  if (!customerId) {
    const customer = await stripe.customers.create({
      email,
      metadata: { userId: auth.user.id },
    });
    customerId = customer.id;

    const { error } = await getAdminSupabase()
      .from("profiles")
      .update({ stripe_customer_id: customerId })
      .eq("id", auth.user.id);

    if (error) {
      console.error("[stripe/checkout] could not store customer id", error.message);
      return jsonError("Could not prepare your billing account.", 500);
    }
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: stripePriceId(), quantity: 1 }],
      client_reference_id: auth.user.id,
      subscription_data: { metadata: { userId: auth.user.id } },
      allow_promotion_codes: true,
      success_url: `${appUrl()}/billing?success=1`,
      cancel_url: `${appUrl()}/billing?canceled=1`,
    });

    if (!session.url) return jsonError("Stripe did not return a checkout URL.", 502);

    return jsonOk({ url: session.url });
  } catch (error) {
    console.error("[stripe/checkout] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not start checkout. Please try again.", 502);
  }
}
